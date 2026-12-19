const express = require('express');

const ADMIN_IDS = new Set(['IG001', 'IG002']);

function registerRecordEditRoutes(app, pool) {
  let schemaReady;
  const ensureSchema = () => {
    if (!schemaReady) {
      schemaReady = pool.query(`
        CREATE TABLE IF NOT EXISTS record_edit_requests (
          id BIGSERIAL PRIMARY KEY,
          record_type VARCHAR(20) NOT NULL CHECK (record_type IN ('marks', 'attendance', 'schedule')),
          roll_no TEXT NOT NULL,
          student_name TEXT,
          test_code TEXT,
          subject_id INTEGER,
          attendance_date DATE,
          class_name TEXT,
          board TEXT,
          original_value TEXT NOT NULL,
          requested_value TEXT NOT NULL,
          requested_by TEXT NOT NULL,
          requested_by_name TEXT,
          status VARCHAR(20) NOT NULL DEFAULT 'Pending'
            CHECK (status IN ('Pending', 'Approved', 'Declined', 'Applied')),
          reviewed_by TEXT,
          review_note TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
          reviewed_at TIMESTAMPTZ,
          applied_at TIMESTAMPTZ
        );
        CREATE INDEX IF NOT EXISTS idx_record_edit_requests_status
          ON record_edit_requests(status, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_record_edit_requests_requester
          ON record_edit_requests(requested_by, status);
      `).then(() => pool.query("ALTER TABLE record_edit_requests ADD COLUMN IF NOT EXISTS class_name TEXT"))
        .then(() => pool.query("ALTER TABLE record_edit_requests ADD COLUMN IF NOT EXISTS board TEXT"))
        .then(() => pool.query(
        "ALTER TABLE record_edit_requests DROP CONSTRAINT IF EXISTS record_edit_requests_record_type_check"
      )).then(() => pool.query(
        "ALTER TABLE record_edit_requests ADD CONSTRAINT record_edit_requests_record_type_check CHECK (record_type IN ('marks','attendance','schedule'))"
      )).catch((error) => {
        schemaReady = null;
        throw error;
      });
    }
    return schemaReady;
  };

  const cleanId = (value) => String(value || '').trim().toUpperCase();
  const isAdmin = (value) => ADMIN_IDS.has(cleanId(value));

  app.post('/record-edit-requests', async (req, res) => {
    const {
      facultyId, recordType, roll_no, test_code, subject_id,
      attendance_date, requested_value, class_name, board
    } = req.body || {};
    const requester = cleanId(facultyId);
    const type = String(recordType || '').trim().toLowerCase();
    const roll = String(roll_no || '').trim();
    const requested = String(requested_value ?? 'EDIT_PERMISSION').trim() || 'EDIT_PERMISSION';

    if (!requester || isAdmin(requester)) {
      return res.status(403).json({ error: 'A valid faculty account is required.' });
    }
    if (!['marks', 'attendance'].includes(type) || !roll) {
      return res.status(400).json({ error: 'recordType and roll_no are required.' });
    }

    try {
      await ensureSchema();
      const facultyResult = await pool.query(
        'SELECT name FROM faculty WHERE UPPER(TRIM(faculty_id)) = $1',
        [requester]
      );
      if (!facultyResult.rows.length) {
        return res.status(403).json({ error: 'Faculty account was not found.' });
      }

      let studentResult;
      let originalValue;
      let testCodeValue = null;
      let subjectIdValue = null;
      let attendanceDateValue = null;

      if (type === 'marks') {
        if (!test_code) return res.status(400).json({ error: 'test_code is required for marks edits.' });
        testCodeValue = String(test_code).trim();
        if (roll === '*') {
          const countResult = await pool.query('SELECT roll_no,marks_obtained,total_marks FROM marks WHERE UPPER(TRIM(test_code)) = UPPER(TRIM($1)) ORDER BY roll_no', [test_code]);
          if (!countResult.rows.length) return res.status(404).json({ error: 'No marks records found for this test code.' });
          studentResult = { rows: [{ name: 'All students' }] };
          originalValue = JSON.stringify(countResult.rows.map(row => ({roll_no:row.roll_no,marks_obtained:String(row.marks_obtained),total_marks:Number(row.total_marks)})));
        } else {
          studentResult = await pool.query('SELECT s.name, m.marks_obtained AS original_value FROM students s JOIN marks m ON UPPER(TRIM(m.roll_no)) = UPPER(TRIM(s.roll_no)) WHERE UPPER(TRIM(s.roll_no)) = UPPER(TRIM($1)) AND UPPER(TRIM(m.test_code)) = UPPER(TRIM($2)) LIMIT 1', [roll, test_code]);
          if (!studentResult.rows.length) return res.status(404).json({ error: 'Marks record not found.' });
          originalValue = String(studentResult.rows[0].original_value);
          const totalResult = await pool.query('SELECT total_marks FROM marks WHERE UPPER(TRIM(roll_no)) = UPPER(TRIM($1)) AND UPPER(TRIM(test_code)) = UPPER(TRIM($2))', [roll, test_code]);
          const total = Number(totalResult.rows[0]?.total_marks);
          if (!['A', 'EDIT_PERMISSION'].includes(requested.toUpperCase())) {
            const n = Number(requested);
            if (!Number.isFinite(n) || n < 0 || (Number.isFinite(total) && n > total)) return res.status(400).json({ error: 'Requested marks must be between 0 and the total marks, or A for absent.' });
          }
        }
      } else {
        const date = String(attendance_date || '').trim();
        const subject = Number(subject_id);
        if (!date || !Number.isInteger(subject) || subject <= 0 || (roll === '*' ? (requested !== 'BULK_EDIT' || !String(class_name || '').trim() || !String(board || '').trim()) : (requested !== 'EDIT_PERMISSION' && !['Present', 'Absent'].includes(requested)))) {
          return res.status(400).json({ error: 'A valid attendance_date, subject_id and Present/Absent value are required.' });
        }
        if (roll === '*') {
          const countResult = await pool.query(
            `SELECT a.roll_no,a.status,s.name FROM attendance a
             JOIN students s ON UPPER(TRIM(s.roll_no)) = UPPER(TRIM(a.roll_no))
             WHERE a.subject_id = $1 AND a.attendance_date = $2
               AND UPPER(TRIM(s.class)) = UPPER(TRIM($3))
               AND UPPER(TRIM(s.board)) = UPPER(TRIM($4))
             ORDER BY a.roll_no`,
            [subject, date, String(class_name).trim(), String(board).trim()]
          );
          if (!countResult.rows.length) return res.status(404).json({ error: 'No attendance records found for the selected subject and date.' });
          studentResult = { rows: [{ name: 'All students' }] };
          originalValue = JSON.stringify(countResult.rows.map(row => ({roll_no:row.roll_no,status:String(row.status)})));
        } else {
          studentResult = await pool.query(
            `SELECT s.name, a.status AS original_value
             FROM students s
             JOIN attendance a ON UPPER(TRIM(a.roll_no)) = UPPER(TRIM(s.roll_no))
             WHERE UPPER(TRIM(s.roll_no)) = UPPER(TRIM($1))
               AND a.subject_id = $2 AND a.attendance_date = $3
             LIMIT 1`,
            [roll, subject, date]
          );
          if (!studentResult.rows.length) return res.status(404).json({ error: 'Attendance record not found.' });
          originalValue = String(studentResult.rows[0].original_value);
        }
        subjectIdValue = subject;
        attendanceDateValue = date;
        if (roll === '*') { studentResult.rows[0].class_name = String(class_name).trim(); studentResult.rows[0].board = String(board).trim(); }
      }

      const pending = await pool.query(
        `SELECT id FROM record_edit_requests
         WHERE record_type = $1 AND UPPER(TRIM(roll_no)) = UPPER(TRIM($2))
           AND COALESCE(UPPER(TRIM(test_code)), '') = COALESCE(UPPER(TRIM($3)), '')
           AND COALESCE(subject_id, 0) = COALESCE($4, 0)
           AND COALESCE(attendance_date, DATE '1900-01-01') = COALESCE($5::date, DATE '1900-01-01')
           AND COALESCE(UPPER(TRIM(class_name)), '') = COALESCE(UPPER(TRIM($6)), '')
           AND COALESCE(UPPER(TRIM(board)), '') = COALESCE(UPPER(TRIM($7)), '')
           AND status IN ('Pending', 'Approved') LIMIT 1`,
        [type, roll, testCodeValue, subjectIdValue, attendanceDateValue, studentResult.rows[0].class_name || null, studentResult.rows[0].board || null]
      );
      if (pending.rows.length) return res.status(409).json({ error: 'An edit request for this record is already pending.' });

      const inserted = await pool.query(
        `INSERT INTO record_edit_requests
          (record_type, roll_no, student_name, test_code, subject_id, attendance_date, class_name, board,
           original_value, requested_value, requested_by, requested_by_name)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
         RETURNING *`,
        [type, roll, studentResult.rows[0].name, testCodeValue, subjectIdValue,
          attendanceDateValue, studentResult.rows[0].class_name || null, studentResult.rows[0].board || null,
          originalValue, (type === 'marks' && roll === '*' && requested.toUpperCase() === 'BULK_EDIT' ? 'BULK_EDIT' : 'Edit permission requested'), requester, facultyResult.rows[0].name]
      );

      const message = roll === '*' ? (type === 'marks' ? `${facultyResult.rows[0].name} requested overall marks edit access for test code ${testCodeValue}.` : `${facultyResult.rows[0].name} requested overall attendance edit access for subject ${subjectIdValue} on ${attendanceDateValue}.`) : `${facultyResult.rows[0].name} requested edit access for ${studentResult.rows[0].name}'s ${type} record.`;
      await pool.query(
        `INSERT INTO faculty_notifications (faculty_id, module_name, message)
         VALUES ('IG001', 'record-edit-request', $1), ('IG002', 'record-edit-request', $1)`,
        [message]
      );
      return res.status(201).json({ message: 'Edit request sent to the admins.', request: inserted.rows[0] });
    } catch (error) {
      console.error('POST /record-edit-requests error:', error);
      return res.status(500).json({ error: 'Could not submit edit request.' });
    }
  });

  app.post('/record-edit-requests/schedule', async (req, res) => {
    const requester = cleanId(req.body?.facultyId);
    const testCode = String(req.body?.test_code || '').trim().toUpperCase();
    if (!requester || isAdmin(requester)) return res.status(403).json({ error: 'A valid faculty account is required.' });
    if (!testCode) return res.status(400).json({ error: 'test_code is required.' });
    try {
      await ensureSchema();
      const faculty = await pool.query('SELECT name FROM faculty WHERE UPPER(TRIM(faculty_id))=$1 LIMIT 1', [requester]);
      if (!faculty.rows.length) return res.status(403).json({ error: 'Faculty account was not found.' });
      const testResult = await pool.query(
        "SELECT test_code,subject_id,test_date,total_marks,portion,chapter,class,board,duration_minutes,registration_end_date,writing_allowed_till FROM tests WHERE UPPER(TRIM(test_code))=UPPER(TRIM($1)) LIMIT 1",
        [testCode]
      );
      if (!testResult.rows.length) return res.status(404).json({ error: 'Posted test not found.' });
      const test = testResult.rows[0];
      const pending = await pool.query(
        "SELECT id FROM record_edit_requests WHERE record_type='schedule' AND UPPER(TRIM(roll_no))=UPPER(TRIM($1)) AND status IN ('Pending','Approved') LIMIT 1",
        ['TEST:' + test.test_code]
      );
      if (pending.rows.length) return res.status(409).json({ error: 'An edit request for this posted test is already pending or approved.' });
      const inserted = await pool.query(
        "INSERT INTO record_edit_requests (record_type,roll_no,student_name,test_code,subject_id,original_value,requested_value,requested_by,requested_by_name) VALUES ('schedule',$1,'Posted test',$2,$3,$4,'EDIT_SCHEDULE',$5,$6) RETURNING *",
        ['TEST:' + test.test_code, test.test_code, test.subject_id, JSON.stringify(test), requester, faculty.rows[0].name]
      );
      const message = faculty.rows[0].name + ' requested permission to edit Regular Student posted test ' + test.test_code + '.';
      await pool.query(
        "INSERT INTO faculty_notifications (faculty_id,module_name,message) VALUES ('IG001','record-edit-request',$1),('IG002','record-edit-request',$1)",
        [message]
      );
      return res.status(201).json({ message: 'Posted test edit request sent to the admins.', request: inserted.rows[0] });
    } catch (error) {
      console.error('POST regular posted-test edit request error:', error);
      return res.status(500).json({ error: 'Could not submit posted-test edit request.' });
    }
  });

  app.get('/record-edit-requests', async (req, res) => {
    const adminId = cleanId(req.query.adminId);
    if (!isAdmin(adminId)) return res.status(403).json({ error: 'Only IG001 and IG002 can review edit requests.' });
    try {
      await ensureSchema();
      const result = await pool.query(
        `SELECT * FROM record_edit_requests
         ORDER BY CASE WHEN status = 'Pending' THEN 0 ELSE 1 END, created_at DESC`
      );
      res.json(result.rows);
    } catch (error) {
      console.error('GET /record-edit-requests error:', error);
      res.status(500).json({ error: 'Could not load edit requests.' });
    }
  });

  app.get('/record-edit-requests/approved', async (req, res) => {
    const facultyId = cleanId(req.query.facultyId);
    if (!facultyId || isAdmin(facultyId)) return res.status(403).json({ error: 'A valid faculty account is required.' });
    try {
      await ensureSchema();
      const result = await pool.query(
        `SELECT * FROM record_edit_requests
         WHERE requested_by = $1 AND status = 'Approved'
         ORDER BY reviewed_at DESC`,
        [facultyId]
      );
      res.json(result.rows);
    } catch (error) {
      console.error('GET approved edit requests error:', error);
      res.status(500).json({ error: 'Could not load approved edit requests.' });
    }
  });

  app.get('/record-edit-requests/mine', async (req, res) => {
    const facultyId = cleanId(req.query.facultyId);
    if (!facultyId || isAdmin(facultyId)) return res.status(403).json({ error: 'A valid faculty account is required.' });
    try {
      await ensureSchema();
      const result = await pool.query(
        `SELECT * FROM record_edit_requests WHERE requested_by = $1 AND status IN ('Pending', 'Approved') ORDER BY created_at DESC`,
        [facultyId]
      );
      res.json(result.rows);
    } catch (error) {
      console.error('GET my edit requests error:', error);
      res.status(500).json({ error: 'Could not load your edit requests.' });
    }
  });
  app.put('/record-edit-requests/:id/review', async (req, res) => {
    const adminId = cleanId(req.body?.adminId);
    const decision = String(req.body?.decision || '').trim().toLowerCase();
    const note = String(req.body?.note || '').trim() || null;
    if (!isAdmin(adminId)) return res.status(403).json({ error: 'Only IG001 and IG002 can review edit requests.' });
    if (!['approve', 'decline'].includes(decision)) return res.status(400).json({ error: 'decision must be approve or decline.' });
    try {
      await ensureSchema();
      const result = await pool.query(
        `UPDATE record_edit_requests
         SET status = $1, reviewed_by = $2, review_note = $3, reviewed_at = CURRENT_TIMESTAMP
         WHERE id = $4 AND status = 'Pending'
         RETURNING *`,
        [decision === 'approve' ? 'Approved' : 'Declined', adminId, note, req.params.id]
      );
      if (!result.rows.length) return res.status(404).json({ error: 'Pending edit request not found.' });
      const request = result.rows[0];
      await pool.query(
        `INSERT INTO faculty_notifications (faculty_id, module_name, message)
         VALUES ($1, 'record-edit-result', $2)`,
        [request.requested_by, `Your edit request #${request.id} was ${request.status.toLowerCase()} by ${adminId}.`]
      );
      res.json({ message: `Edit request ${request.status.toLowerCase()}.`, request });
    } catch (error) {
      console.error('PUT edit request review error:', error);
      res.status(500).json({ error: 'Could not review edit request.' });
    }
  });

  app.post('/record-edit-requests/:id/apply-bulk', async (req, res) => {
    const facultyId = cleanId(req.body?.facultyId);
    const records = Array.isArray(req.body?.records) ? req.body.records : [];
    if (!facultyId || isAdmin(facultyId)) return res.status(403).json({ error: 'A valid faculty account is required.' });
    if (!records.length || records.length > 500) return res.status(400).json({ error: 'Provide between 1 and 500 attendance changes.' });
    try {
      await ensureSchema();
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const requestResult = await client.query(
          `SELECT * FROM record_edit_requests
           WHERE id = $1 AND requested_by = $2 AND status = 'Approved'
           FOR UPDATE`,
          [req.params.id, facultyId]
        );
        if (!requestResult.rows.length) {
          await client.query('ROLLBACK');
          return res.status(403).json({ error: 'No approved overall edit permission exists.' });
        }
        const request = requestResult.rows[0];
        if (request.record_type !== 'attendance' || request.roll_no !== '*') {
          await client.query('ROLLBACK');
          return res.status(400).json({ error: 'Bulk apply is available only for an approved overall attendance request.' });
        }
        let snapshot;
        try { snapshot = JSON.parse(request.original_value || '[]'); } catch { snapshot = null; }
        if (!Array.isArray(snapshot)) {
          await client.query('ROLLBACK');
          return res.status(409).json({ error: 'The approved attendance snapshot is invalid. Submit a new request.' });
        }
        const seen = new Set();
        for (const record of records) {
          const targetRoll = String(record?.roll_no || '').trim().toUpperCase();
          const value = String(record?.newValue ?? '').trim();
          const original = snapshot.find(row => String(row.roll_no || '').trim().toUpperCase() === targetRoll);
          if (!targetRoll || seen.has(targetRoll) || !original || !['Present', 'Absent'].includes(value)) {
            await client.query('ROLLBACK');
            return res.status(400).json({ error: 'Each record must contain a unique roll_no from the approved snapshot and a valid attendance status.' });
          }
          seen.add(targetRoll);
          const updated = await client.query(
            `UPDATE attendance SET status = $1, edited_by = $2, edited_at = CURRENT_TIMESTAMP
             WHERE UPPER(TRIM(roll_no)) = UPPER(TRIM($3))
               AND subject_id = $4 AND attendance_date = $5
               AND UPPER(TRIM(status)) = UPPER(TRIM($8))
               AND EXISTS (
                 SELECT 1 FROM students s
                 WHERE UPPER(TRIM(s.roll_no)) = UPPER(TRIM(attendance.roll_no))
                   AND UPPER(TRIM(s.class)) = UPPER(TRIM($6))
                   AND UPPER(TRIM(s.board)) = UPPER(TRIM($7))
               )
             RETURNING roll_no`,
            [value, facultyId, targetRoll, request.subject_id, request.attendance_date, request.class_name, request.board, original.status]
          );
          if (!updated.rows.length) {
            await client.query('ROLLBACK');
            return res.status(409).json({ error: 'Attendance for ' + targetRoll + ' changed after approval. No bulk changes were saved; submit a new request.' });
          }
        }
        await client.query(
          `UPDATE record_edit_requests SET status = 'Applied', applied_at = CURRENT_TIMESTAMP
           WHERE id = $1 AND status = 'Approved'`,
          [request.id]
        );
        await client.query('COMMIT');
        return res.json({ message: 'Overall attendance changes saved successfully.', saved_count: records.length });
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    } catch (error) {
      console.error('Bulk overall attendance edit error:', error);
      res.status(500).json({ error: 'Could not save overall attendance changes.' });
    }
  });

  app.post('/record-edit-requests/:id/finish', async (req, res) => {
    const facultyId = cleanId(req.body?.facultyId);
    if (!facultyId || isAdmin(facultyId)) return res.status(403).json({ error: 'A valid faculty account is required.' });
    try {
      await ensureSchema();
      const result = await pool.query("UPDATE record_edit_requests SET status = 'Applied', applied_at = CURRENT_TIMESTAMP WHERE id = $1 AND requested_by = $2 AND record_type IN ('marks','attendance') AND roll_no = '*' AND status = 'Approved' RETURNING id", [req.params.id, facultyId]);
      if (!result.rows.length) return res.status(403).json({ error: 'No active overall edit approval found.' });
      res.json({ message: 'Overall edit session completed.' });
    } catch (error) {
      console.error('Finish overall marks edit error:', error);
      res.status(500).json({ error: 'Could not finish overall edit session.' });
    }
  });
  app.post('/record-edit-requests/:id/apply', async (req, res) => {
    const facultyId = cleanId(req.body?.facultyId);
    const newValue = String(req.body?.newValue ?? '').trim();
    if (!facultyId || isAdmin(facultyId)) return res.status(403).json({ error: 'A valid faculty account is required.' });
    try {
      await ensureSchema();
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const requestResult = await client.query(
          `SELECT * FROM record_edit_requests
           WHERE id = $1 AND requested_by = $2 AND status = 'Approved'
           FOR UPDATE`,
          [req.params.id, facultyId]
        );
        if (!requestResult.rows.length) {
          await client.query('ROLLBACK');
          return res.status(403).json({ error: 'No approved edit permission exists for this record.' });
        }
        const request = requestResult.rows[0];
        if (request.record_type === 'schedule') {
          const testCode = String(request.test_code || '').trim().toUpperCase();
          let snapshot;
          try { snapshot = JSON.parse(request.original_value || '{}'); } catch { snapshot = null; }
          const form = req.body?.schedule || {};
          if (!testCode || !snapshot || !form.subject_id || !form.test_date ||
              !Number.isFinite(Number(form.total_marks)) || Number(form.total_marks) <= 0 ||
              !form.class_name || !form.board ||
              !Number.isFinite(Number(form.duration_minutes)) || Number(form.duration_minutes) <= 0 ||
              !form.registration_end_date || !form.writing_allowed_till) {
            await client.query('ROLLBACK');
            return res.status(400).json({ error: 'Complete and valid posted-test details are required.' });
          }
          if (form.registration_end_date >= form.test_date || form.writing_allowed_till < form.test_date) {
            await client.query('ROLLBACK');
            return res.status(400).json({ error: 'Registration must end before the test date and writing allowed till cannot be before the test date.' });
          }
          const currentResult = await client.query(
            "SELECT test_code,subject_id,test_date,total_marks,portion,chapter,class,board,duration_minutes,registration_end_date,writing_allowed_till FROM tests WHERE UPPER(TRIM(test_code))=UPPER(TRIM($1)) FOR UPDATE",
            [testCode]
          );
          if (!currentResult.rows.length) {
            await client.query('ROLLBACK');
            return res.status(404).json({ error: 'Posted test no longer exists.' });
          }
          const current = currentResult.rows[0];
          const fields = ['subject_id','test_date','total_marks','portion','chapter','class','board','duration_minutes','registration_end_date','writing_allowed_till'];
          const normalizeSnapshotValue = (value) => value instanceof Date ? value.toISOString().slice(0,10) : String(value ?? '').slice(0,10);
          const unchanged = fields.every((field) => normalizeSnapshotValue(current[field]) === normalizeSnapshotValue(snapshot[field]));
          if (!unchanged) {
            await client.query('ROLLBACK');
            return res.status(409).json({ error: 'This posted test changed after the request. Submit a new request.' });
          }
          const updated = await client.query(
            "UPDATE tests SET subject_id=$1,test_date=$2,total_marks=$3,portion=$4,chapter=$5,class=$6,board=$7,duration_minutes=$8,registration_end_date=$9,writing_allowed_till=$10 WHERE UPPER(TRIM(test_code))=UPPER(TRIM($11)) RETURNING *",
            [Number(form.subject_id),form.test_date,Number(form.total_marks),form.portion || '',form.chapter || '',String(form.class_name).trim(),String(form.board).trim(),Number(form.duration_minutes),form.registration_end_date,form.writing_allowed_till,testCode]
          );
          await client.query("UPDATE record_edit_requests SET status='Applied',applied_at=CURRENT_TIMESTAMP WHERE id=$1", [request.id]);
          await client.query('COMMIT');
          return res.json({ message: 'Approved posted-test edit applied successfully.', test: updated.rows[0] });
        }
        if (request.record_type === 'attendance' && request.roll_no === '*') {
          const targetRoll = String(req.body?.roll_no || '').trim().toUpperCase();
          let snapshot;
          try { snapshot = JSON.parse(request.original_value || '[]'); } catch { snapshot = null; }
          const original = Array.isArray(snapshot) ? snapshot.find(row => String(row.roll_no || '').trim().toUpperCase() === targetRoll) : null;
          if (!targetRoll || !original || !['Present', 'Absent'].includes(newValue)) {
            await client.query('ROLLBACK');
            return res.status(400).json({ error: 'roll_no must be included in the approved attendance snapshot and a valid status is required.' });
          }
          const updated = await client.query(
            `UPDATE attendance SET status = $1, edited_by = $2, edited_at = CURRENT_TIMESTAMP
             WHERE UPPER(TRIM(roll_no)) = UPPER(TRIM($3))
               AND subject_id = $4 AND attendance_date = $5
               AND UPPER(TRIM(status)) = UPPER(TRIM($8))
               AND EXISTS (SELECT 1 FROM students s WHERE UPPER(TRIM(s.roll_no)) = UPPER(TRIM(attendance.roll_no)) AND UPPER(TRIM(s.class)) = UPPER(TRIM($6)) AND UPPER(TRIM(s.board)) = UPPER(TRIM($7)))
             RETURNING roll_no`,
            [newValue, facultyId, targetRoll, request.subject_id, request.attendance_date, request.class_name, request.board, original.status]
          );
          if (!updated.rows.length) {
            await client.query('ROLLBACK');
            return res.status(409).json({ error: 'Attendance changed after overall edit approval was requested. Submit a new request.' });
          }
          await client.query('COMMIT');
          return res.json({ message: 'Approved attendance updated successfully.' });
        }
        if (request.record_type === 'marks' && request.roll_no === '*') {
          const targetRoll = String(req.body?.roll_no || '').trim().toUpperCase();
          let snapshot;
          try { snapshot = JSON.parse(request.original_value || '[]'); } catch { snapshot = null; }
          const original = Array.isArray(snapshot) ? snapshot.find(row => String(row.roll_no || '').trim().toUpperCase() === targetRoll) : null;
          if (!targetRoll || !original) { await client.query('ROLLBACK'); return res.status(400).json({ error: 'roll_no must be included in the approved marks snapshot.' }); }
          const target = await client.query('SELECT marks_obtained,total_marks FROM marks WHERE UPPER(TRIM(roll_no)) = UPPER(TRIM($1)) AND UPPER(TRIM(test_code)) = UPPER(TRIM($2)) FOR UPDATE', [targetRoll, request.test_code]);
          if (!target.rows.length) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Marks record not found for this test code.' }); }
          if (String(target.rows[0].marks_obtained).trim().toUpperCase() !== String(original.marks_obtained).trim().toUpperCase()) { await client.query('ROLLBACK'); return res.status(409).json({ error: 'Marks changed after overall edit approval was requested. Submit a new request.' }); }
          const value = newValue.toUpperCase();
          const total = Number(target.rows[0].total_marks);
          if (!value || (value !== 'A' && (!Number.isFinite(Number(value)) || Number(value) < 0 || Number(value) > total))) { await client.query('ROLLBACK'); return res.status(400).json({ error: 'Marks must be within the test total, or A for absent.' }); }
          const percent = value === 'A' ? 0 : Number(value) / total * 100;
          const comment = value === 'A' ? 'Absent' : percent >= 90 ? 'Excellent' : percent >= 75 ? 'Very Good' : percent >= 60 ? 'Good' : percent >= 40 ? 'Average' : 'Needs Improvement';
          const facultyResult = await client.query(
            'SELECT name FROM faculty WHERE UPPER(TRIM(faculty_id)) = $1 LIMIT 1',
            [facultyId]
          );
          const facultyName = String(facultyResult.rows[0]?.name || facultyId);
          await client.query(
            'UPDATE marks SET marks_obtained = $1, comments = $2, updated_by = $3, updated_by_name = $4, updated_at = CURRENT_TIMESTAMP ' +
            'WHERE UPPER(TRIM(roll_no)) = UPPER(TRIM($5)) AND UPPER(TRIM(test_code)) = UPPER(TRIM($6))',
            [value, comment, facultyId, facultyName, targetRoll, request.test_code]
          );
          await client.query('COMMIT');
          return res.json({ message: 'Approved mark updated successfully.' });
        }
        const currentResult = request.record_type === 'marks'
          ? await client.query(
              'SELECT marks_obtained AS current_value FROM marks WHERE UPPER(TRIM(roll_no)) = UPPER(TRIM($1)) AND UPPER(TRIM(test_code)) = UPPER(TRIM($2)) FOR UPDATE',
              [request.roll_no, request.test_code]
            )
          : await client.query(
              'SELECT status AS current_value FROM attendance WHERE UPPER(TRIM(roll_no)) = UPPER(TRIM($1)) AND subject_id = $2 AND attendance_date = $3 FOR UPDATE',
              [request.roll_no, request.subject_id, request.attendance_date]
            );
        const currentValue = currentResult.rows.length ? String(currentResult.rows[0].current_value).trim() : '';
        const originalValue = String(request.original_value).trim();
        const valuesMatch = request.record_type === 'marks' &&
            currentValue.toUpperCase() !== 'A' && originalValue.toUpperCase() !== 'A'
          ? Number(currentValue) === Number(originalValue)
          : currentValue.toUpperCase() === originalValue.toUpperCase();
        if (!currentResult.rows.length || !valuesMatch) {
          await client.query('ROLLBACK');
          return res.status(409).json({ error: 'This record changed after the request was submitted. Please submit a new edit request.' });
        }
        if (!newValue) {
          await client.query('ROLLBACK');
          return res.status(400).json({ error: 'newValue is required.' });
        }
        if (request.record_type === 'marks') {
          if (newValue.toUpperCase() !== 'A') {
            const n = Number(newValue);
            const totalResult = await client.query(
              'SELECT total_marks FROM marks WHERE UPPER(TRIM(roll_no)) = UPPER(TRIM($1)) AND UPPER(TRIM(test_code)) = UPPER(TRIM($2))',
              [request.roll_no, request.test_code]
            );
            const total = Number(totalResult.rows[0]?.total_marks);
            if (!totalResult.rows.length || !Number.isFinite(n) || n < 0 || n > total) {
              await client.query('ROLLBACK');
              return res.status(400).json({ error: 'Marks must be within the test total, or A for absent.' });
            }
          }
          const clean = newValue.toUpperCase();
          const totalResult = await client.query(
            'SELECT total_marks FROM marks WHERE UPPER(TRIM(roll_no)) = UPPER(TRIM($1)) AND UPPER(TRIM(test_code)) = UPPER(TRIM($2))',
            [request.roll_no, request.test_code]
          );
          if (!totalResult.rows.length) {
            await client.query('ROLLBACK');
            return res.status(404).json({ error: 'Marks record no longer exists.' });
          }
          const total = Number(totalResult.rows[0].total_marks);
          const comment = clean === 'A' ? 'Absent' : Number(clean) / total * 100 >= 90 ? 'Excellent' : Number(clean) / total * 100 >= 75 ? 'Very Good' : Number(clean) / total * 100 >= 60 ? 'Good' : Number(clean) / total * 100 >= 40 ? 'Average' : 'Needs Improvement';
          const facultyResult = await client.query(
            'SELECT name FROM faculty WHERE UPPER(TRIM(faculty_id)) = $1 LIMIT 1',
            [facultyId]
          );
          const facultyName = String(facultyResult.rows[0]?.name || facultyId);
          await client.query(
            `UPDATE marks
             SET marks_obtained = $1, comments = $2,
                 updated_by = $3, updated_by_name = $4,
                 updated_at = CURRENT_TIMESTAMP
             WHERE UPPER(TRIM(roll_no)) = UPPER(TRIM($5))
               AND UPPER(TRIM(test_code)) = UPPER(TRIM($6))`,
            [clean, comment, facultyId, facultyName, request.roll_no, request.test_code]
          );
        } else {
          if (!['Present', 'Absent'].includes(newValue)) {
            await client.query('ROLLBACK');
            return res.status(400).json({ error: 'Attendance must be Present or Absent.' });
          }
          const updated = await client.query(
            `UPDATE attendance SET status = $1, edited_by = $2, edited_at = CURRENT_TIMESTAMP
             WHERE UPPER(TRIM(roll_no)) = UPPER(TRIM($3)) AND subject_id = $4 AND attendance_date = $5
             RETURNING roll_no`,
            [newValue, facultyId, request.roll_no, request.subject_id, request.attendance_date]
          );
          if (!updated.rows.length) {
            await client.query('ROLLBACK');
            return res.status(404).json({ error: 'Attendance record no longer exists.' });
          }
        }
        await client.query(
          `UPDATE record_edit_requests SET status = 'Applied', applied_at = CURRENT_TIMESTAMP
           WHERE id = $1`,
          [request.id]
        );
        await client.query('COMMIT');
        res.json({ message: 'Approved edit applied successfully.' });
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    } catch (error) {
      console.error('POST edit request apply error:', error);
      res.status(500).json({ error: 'Could not apply approved edit.' });
    }
  });
}

module.exports = registerRecordEditRoutes;
