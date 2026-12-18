-- The KIDS control centre — the people who run the programme, and the groups
-- they run it for.
--
-- Kept apart from src/lib/app/schema.sql for the same reason that file is kept
-- apart from the exam's: they answer different questions. `app_*` describes a
-- student's own account. This file describes the *institute* — who works here,
-- who may change things, which children are taught together, and who did what.
--
-- The rule that shapes every table below: a batch is a ROW, never a list in
-- code. export_for_web.py and make_results_xlsx.py each name their batches in
-- a Python literal, and a batch added to one but not the other disappears from
-- the results with no error at all. That has already cost a rebuild once. The
-- office must be able to create a batch, move a child between batches and
-- retire a batch without anybody deploying anything.


-- ------------------------------------------------------------- the staff ---

-- One row per person who may sign in to /admin — the KIDS office and the
-- teachers they create.
--
-- This table exists because the shared key could not survive what /admin became.
-- A single KIDS_ADMIN_KEY was right while /admin only *watched* one exam: the
-- worst a stolen key could do was show somebody numbers. A page that can
-- reassign a child's batch needs to answer "who did that", and a shared key
-- makes every audit row read `admin`. See src/lib/admin/auth.ts, which now
-- holds that key for bootstrap and lock-out only.
create table if not exists admin_staff (
  -- Typed at sign-in, so it has to be sayable down a phone: A-0001 for the
  -- office, T-0001 for a teacher. Assigned by nextStaffId() in staff.ts, never
  -- chosen by the person, so two teachers cannot pick the same one.
  staff_id        text        primary key,
  full_name       text        not null,
  -- 'admin' may create staff, batches and rosters. 'teacher' may see only the
  -- batches they are assigned to. There is deliberately no third role: a role
  -- nobody has yet is a permission check nobody has tested.
  role            text        not null check (role in ('admin', 'teacher')),
  -- scrypt, salted per account, in the format src/lib/app/passwords.ts writes.
  -- The same hashing the children get; there is no reason for staff to have
  -- weaker storage than a fifteen-year-old.
  password_hash   text        not null,
  phone           text,
  -- True from the moment an admin creates the account. The one-time password
  -- is shown on screen once and must be replaced at first sign-in, so an
  -- office-issued password can never become a standing one.
  must_change     boolean     not null default true,
  -- Same lockout as the student app: three wrong passwords, then fifteen
  -- minutes. Staff accounts are the ones worth guessing at, so they get the
  -- protection too.
  failed_attempts integer     not null default 0,
  locked_until    timestamptz,
  last_sign_in_at timestamptz,
  created_at      timestamptz not null default now(),
  -- Null only for the first admin, who is bootstrapped from KIDS_ADMIN_KEY and
  -- therefore has no creator to name.
  created_by      text        references admin_staff (staff_id),
  -- Disabling, never deleting. A teacher who leaves must stop being able to
  -- sign in, but the batches they taught and the rows they wrote have to keep
  -- pointing at a real name.
  disabled_at     timestamptz,
  disabled_by     text        references admin_staff (staff_id)
);

create index if not exists admin_staff_role_idx on admin_staff (role, disabled_at);


-- ----------------------------------------------------------- the batches ---

-- A teaching group. The coaching programme's unit.
--
-- Nothing here assumes the Class X coaching cohort or its size. The programme
-- that starts with 65 children in one class will not be the only one, and a
-- table that hardcodes this term's shape has to be migrated to survive the next.
create table if not exists admin_batches (
  id           bigserial   primary key,
  name         text        not null,
  -- Free text on purpose: 'X', 'IX', 'XI Science'. The students table's own
  -- class values are not a closed set either (see the 46 students whose two
  -- class columns disagree), so a foreign key here would refuse real children.
  class_label  text,
  -- 'HINDI' | 'BENGALI' | 'URDU' | null. Matches students.medium when set, and
  -- null means the batch is mixed or it does not matter.
  medium       text,
  notes        text,
  created_at   timestamptz not null default now(),
  created_by   text        not null references admin_staff (staff_id),
  -- Retired, not deleted — a finished term's roster is the record of who was
  -- taught, and next term's report will want it.
  archived_at  timestamptz
);

create unique index if not exists admin_batches_name_idx
  on admin_batches (lower(name)) where archived_at is null;


-- Which children are in a batch.
--
-- `removed_at` rather than a delete: "was Ayesha in the morning batch in
-- October" is a question somebody will ask in January, and a deleted row
-- cannot answer it. The partial unique index below is what keeps that honest —
-- a child may be in a batch once at a time, and may be re-added after being
-- removed.
create table if not exists admin_batch_members (
  id         bigserial   primary key,
  batch_id   bigint      not null references admin_batches (id),
  uid        char(9)     not null references students (uid),
  added_at   timestamptz not null default now(),
  added_by   text        not null references admin_staff (staff_id),
  removed_at timestamptz,
  removed_by text        references admin_staff (staff_id)
);

create unique index if not exists admin_batch_members_current_idx
  on admin_batch_members (batch_id, uid) where removed_at is null;

create index if not exists admin_batch_members_uid_idx
  on admin_batch_members (uid) where removed_at is null;


-- Which teachers take a batch, and for what.
--
-- Many-to-many both ways by design: one batch has several teachers, and one
-- teacher takes several batches. `subject` is null when a teacher takes the
-- whole batch rather than one paper.
create table if not exists admin_batch_teachers (
  id          bigserial   primary key,
  batch_id    bigint      not null references admin_batches (id),
  staff_id    text        not null references admin_staff (staff_id),
  subject     text,
  assigned_at timestamptz not null default now(),
  assigned_by text        not null references admin_staff (staff_id),
  removed_at  timestamptz,
  removed_by  text        references admin_staff (staff_id)
);

create unique index if not exists admin_batch_teachers_current_idx
  on admin_batch_teachers (batch_id, staff_id, coalesce(subject, ''))
  where removed_at is null;


-- ------------------------------------------------------------- the audit ---

-- Append-only. The whole reason named accounts replaced the shared key.
--
-- Every write the control centre makes lands here, before or alongside the
-- change itself. `detail` never carries a password, a hash, or any part of
-- either — the same rule app_events keeps.
--
-- The August link-sharing dispute was unwinnable because nothing had been
-- written down. This is that lesson applied to the office rather than to the
-- students.
create table if not exists admin_events (
  id          bigserial   primary key,
  at          timestamptz not null default now(),
  -- The staff_id that did it, or 'bootstrap' for the one action the shared key
  -- can still take. Not a foreign key: an audit row must outlive any attempt
  -- to tidy up the staff table.
  actor       text        not null,
  action      text        not null,   -- staff_created | staff_disabled | staff_enabled
                                      -- | password_reset | signin | signout | bad_password
                                      -- | locked | batch_created | batch_archived
                                      -- | member_added | member_removed
                                      -- | teacher_assigned | teacher_unassigned
                                      -- | post_written | post_retracted
  target_kind text,                   -- staff | batch | student | post
  target_id   text,
  detail      jsonb
);

create index if not exists admin_events_at_idx on admin_events (at desc);
create index if not exists admin_events_target_idx on admin_events (target_kind, target_id, at desc);


-- ---------------------------------------------------------- live classes ---

-- A class in the timetable, and later the room it was taught in.
--
-- The coaching programme is three to four months of Class X teaching, run
-- inside the app rather than on Google Meet. A row here is scheduled by the
-- office before it happens, becomes joinable when the teacher starts it, and
-- keeps its recording link afterwards.
--
-- `room` is the Jitsi room name, minted once and never reused. It is random
-- rather than derived from the date because a guessable room is one a child
-- can type into a public Jitsi instance and sit in alone. It is not the
-- security boundary either way — the server refuses anyone without a signed
-- token — but there is no reason to publish a name.
--
-- A class belongs to a batch, never to a list of students: the same rule the
-- rest of the control centre keeps, so that a child moved between batches is
-- moved once.
create table if not exists admin_classes (
  id           bigserial   primary key,
  batch_id     bigint      not null references admin_batches (id),
  title        text        not null,
  subject      text,
  starts_at    timestamptz not null,
  minutes      integer     not null default 90,
  room         text        not null unique,
  created_at   timestamptz not null default now(),
  created_by   text        not null references admin_staff (staff_id),
  -- Set when the teacher opens the room. Until then no student token is
  -- minted, so "starts at 6" is a plan and this is the fact.
  started_at   timestamptz,
  started_by   text        references admin_staff (staff_id),
  ended_at     timestamptz,
  cancelled_at timestamptz,
  cancelled_by text        references admin_staff (staff_id),
  -- The unlisted YouTube link, pasted after the class. Jibri needs roughly its
  -- own machine, so the teacher records locally and posts it.
  recording_url text
);

create index if not exists admin_classes_batch_idx
  on admin_classes (batch_id, starts_at desc);

create index if not exists admin_classes_upcoming_idx
  on admin_classes (starts_at) where cancelled_at is null;


-- Who was issued a token for a class.
--
-- Read this for what it is. A row means the person tapped Join and we signed a
-- token for them — not that they stayed, listened, or were awake. Every figure
-- off this table is a FLOOR, the same caveat the result-page counter carries:
-- we can prove nobody got in without a row here, and nothing more than that.
--
-- Presence proper would come from the server's own events. It is not built,
-- and this table is not it.
create table if not exists admin_class_attendance (
  id         bigserial   primary key,
  class_id   bigint      not null references admin_classes (id),
  -- Exactly one of these is set. A teacher is not a student and must not be
  -- counted as one when the register is read.
  uid        text        references students (uid),
  staff_id   text        references admin_staff (staff_id),
  moderator  boolean     not null default false,
  first_at   timestamptz not null default now(),
  last_at    timestamptz not null default now(),
  tokens     integer     not null default 1,
  constraint admin_class_attendance_who
    check ((uid is not null) <> (staff_id is not null))
);

create unique index if not exists admin_class_attendance_student_idx
  on admin_class_attendance (class_id, uid) where uid is not null;

create unique index if not exists admin_class_attendance_staff_idx
  on admin_class_attendance (class_id, staff_id) where staff_id is not null;


-- ------------------------------------------------- admin_class_recordings --
--
-- A recorded class, as a video in the KIDS Google Drive.
--
-- Written by the class server, not by a person: Jibri records the room, its
-- finalize script uploads the file straight to Drive and then tells
-- /api/live/recording which Drive file it made (src/lib/admin/recordings.ts).
-- More than one row per class is normal -- a recorder that restarts mid-class
-- leaves two files, and both are the lesson.
--
-- Who may watch is computed when they look, like posts: the class's batch as
-- it is NOW. The video itself is shared "anyone with the link" so Google's
-- player can stream it (Umar's ruling, 2 Oct 2026 -- see shareForViewing).
create table if not exists admin_class_recordings (
  id        bigserial   primary key,
  class_id  bigint      not null references admin_classes (id),
  drive_id  text        not null unique,
  name      text        not null,
  bytes     bigint      not null,
  added_at  timestamptz not null default now(),
  -- Taken off students' screens, never deleted here. The Drive file is
  -- unshared at the same moment.
  hidden_at timestamptz,
  hidden_by text        references admin_staff (staff_id)
);

create index if not exists admin_class_recordings_class_idx
  on admin_class_recordings (class_id, added_at);


-- ----------------------------------------------------------------- posts ---
--
-- Something the office wants to say, that is not derivable from a child's own
-- record.
--
-- Everything else in the student's notice list is COMPUTED — results published,
-- a paper opening, today's set waiting (see src/lib/app/notices.ts). A post is
-- the one kind that cannot be: "no class on Thursday, Eid" is not a fact about
-- anybody's marks, so somebody has to type it.
--
-- What has NOT changed is the fan-out. One row is written here, and every
-- student who should see it computes that when they look, exactly as the other
-- four kinds do. There is no per-student copy, so there is no job to write, no
-- job to retry, and nothing to repair when a child joins a batch tomorrow — a
-- post written last week is simply there for them the moment they are added,
-- and gone the moment they are removed. A table of 9,714 rows per announcement
-- would have had to answer all three of those questions.
--
-- A post is never edited. Retract it and write another: the notice's key is
-- `post:<id>`, and a student who has read one has read the words that were
-- there. Editing the body under a read mark would tell somebody they had been
-- told something they were never shown.
create table if not exists admin_posts (
  id           bigserial   primary key,
  title        text        not null,
  body         text        not null,
  -- 'all' reaches every claimed account. 'batch' reaches whoever is in that
  -- batch AT THE MOMENT THEY LOOK, which is why batch_id is a reference and not
  -- a captured list of UIDs.
  audience     text        not null check (audience in ('all', 'batch')),
  batch_id     bigint      references admin_batches (id),
  posted_at    timestamptz not null default now(),
  posted_by    text        not null references admin_staff (staff_id),
  -- Taken down, never deleted: "what did the office tell them in October" is a
  -- question with the same shape as "who was in the morning batch", and the
  -- audit row alone does not carry the words.
  retracted_at timestamptz,
  retracted_by text        references admin_staff (staff_id),
  constraint admin_posts_audience_batch
    check ((audience = 'batch') = (batch_id is not null))
);

create index if not exists admin_posts_live_idx
  on admin_posts (posted_at desc) where retracted_at is null;


-- ------------------------------------------------------- admin_post_files --
--
-- Notes, photos and papers attached to a post. The bytes live in the KIDS
-- Google Drive (src/lib/drive.ts), never in this database and never on a public
-- link: a student reaches a file only through /app/files/<id>, which asks the
-- same question postsFor asks -- may this child see this post, now?
--
-- No retraction column of its own. A file is visible exactly while its post is,
-- so taking the post down takes its files with it.
create table if not exists admin_post_files (
  id          bigserial   primary key,
  post_id     bigint      not null references admin_posts (id),
  drive_id    text        not null unique,
  name        text        not null,
  mime        text        not null,
  bytes       bigint      not null,
  position    int         not null default 0,
  uploaded_by text        not null references admin_staff (staff_id),
  added_at    timestamptz not null default now()
);

create index if not exists admin_post_files_post_idx on admin_post_files (post_id, position);


-- ----------------------------------------------------------- registrations --
--
-- A child who is not on the SET 2026 register asking to be.
--
-- Every one of the 9,652 UIDs in `students` was minted outside this repo, by
-- build_seed.py, from the master workbook on Umar's laptop. The app has never
-- created one, and `students` has deliberately been read-only from /admin,
-- because a correction made only here is reverted by the next reseed.
--
-- Registration changes that, and the shape of this table is what keeps it safe.
-- An application is NOT a student. It has no UID, it is invisible to the exam,
-- the merit list and every published total, and it stays that way until a named
-- office account approves it -- Umar's ruling, 13 September. Approval is the
-- moment a UID is minted and a row appears in `students`; before that there is
-- nothing to revert and nothing to leak.
--
-- The school is chosen from the register, never typed. `school_code` is NOT a
-- school identifier -- it is a per-centre index, and SC-01 names twenty-one
-- different schools -- so a school is (centre_code, school_code) and this table
-- stores both. 133 such pairs exist, with no collisions.

create table if not exists app_registrations (
  id           bigserial   primary key,

  -- What the family typed. Kept exactly as entered even after approval, so a
  -- dispute about a misspelt name can be answered with what was actually
  -- submitted rather than with what the office corrected it to.
  name         text        not null,
  -- DD-MM-YYYY, matching `students.dob`, which is TEXT in that format and is
  -- printed on the admit card the same way. Parsing it into a Date turns every
  -- row into "Invalid Date" -- the claim screen already asks for day, month and
  -- year in three boxes for exactly this reason.
  dob          text        not null,
  class        text        not null,          -- IX | X | XI | XII
  stream       text,                          -- XI/XII only
  centre_code  text        not null,
  school_code  text        not null,
  school_name  text        not null,
  guardian_phone text,

  -- Where the application came from, so the office can tell an app
  -- registration from anything added later by another route.
  source       text        not null default 'app',

  -- The device that applied. This is what lets the app show a pending
  -- application to the phone that made it, before any account exists to sign
  -- in to -- and what makes "their app automatically opens their profile"
  -- possible without a second login.
  device_id    text,

  status       text        not null default 'pending'
                 check (status in ('pending', 'approved', 'rejected', 'withdrawn')),
  applied_at   timestamptz not null default now(),

  -- Set on approval. The UID minted for this child, and who minted it.
  uid          char(9)     references students (uid),
  decided_at   timestamptz,
  decided_by   text        references admin_staff (staff_id),
  -- Shown to the family, so a rejection is never a silent disappearance.
  reason       text,

  -- What the duplicate guard found when the application was made: the UIDs of
  -- existing students with the same name and date of birth. Stored rather than
  -- recomputed, because the office needs to see what the machine saw at the
  -- time it decided, not what the register looks like today.
  possible_duplicates jsonb not null default '[]'::jsonb
);

create index if not exists app_registrations_pending_idx
  on app_registrations (applied_at) where status = 'pending';
create index if not exists app_registrations_device_idx
  on app_registrations (device_id) where status = 'pending';
create index if not exists app_registrations_school_idx
  on app_registrations (centre_code, school_code) where status = 'pending';

-- One pending application per device. Not a security boundary -- a determined
-- person clears app data and applies again -- but it stops the commonest real
-- problem, which is a parent tapping Apply three times on a slow connection
-- and the office seeing triplets.
create unique index if not exists app_registrations_one_per_device
  on app_registrations (device_id) where status = 'pending' and device_id is not null;

-- The counter that mints a UID.
--
-- A UID is District(1) + Centre(2) + School(2) + GlobalSeq(4), so only the last
-- four digits count up, and they count up ACROSS THE WHOLE REGISTER rather than
-- within a school. The highest in use is 9719.
--
-- A table rather than `max(right(uid,4)) + 1`, because two approvals a second
-- apart would read the same maximum and mint the same UID. One row, locked by
-- the update that increments it, so the database serialises what the office
-- cannot.
create table if not exists uid_sequence (
  id      boolean     primary key default true check (id),
  next    integer     not null,
  updated_at timestamptz not null default now()
);


-- ------------------------------------------------------------- corrections --
--
-- A student saying "that is not my name" -- or date of birth, class, stream or
-- school.
--
-- `students` is built from the master workbook, and every earlier correction
-- made only in the database was silently reverted by the next reseed. Two
-- things here stop that happening again. Every approved correction is kept as a
-- row, so scripts/seed-students.ts can put it back after any reseed; and every
-- one can be exported, so the workbook itself can be brought into line and the
-- two sources stop disagreeing.
--
-- One row per FIELD, not per request. A student who asks to change their name
-- and their class has asked two questions, and the office may be sure of one
-- and not the other.

create table if not exists app_corrections (
  id           bigserial   primary key,
  uid          char(9)     not null references students (uid),
  field        text        not null check (field in ('name', 'dob', 'class', 'stream', 'school', 'phone')),
  -- What the register said when the request was made. Stored, because the
  -- register may change before anybody looks, and the office has to judge the
  -- request against what the student actually saw.
  old_value    text,
  -- For 'school' this is the pair 'CTR-13|SC-04', because a school is the pair
  -- and never its code alone. The UID does NOT change when a school does: a UID
  -- is who the child is, not where they sit, and changing it would orphan every
  -- mark they have.
  new_value    text        not null,
  note         text,
  status       text        not null default 'pending'
                 check (status in ('pending', 'approved', 'rejected')),
  requested_at timestamptz not null default now(),
  decided_at   timestamptz,
  decided_by   text        references admin_staff (staff_id),
  reason       text
);

-- One open question per field per student: asking again replaces nothing, it
-- is simply refused until the first is answered.
create unique index if not exists app_corrections_one_open
  on app_corrections (uid, field) where status = 'pending';
create index if not exists app_corrections_pending_idx
  on app_corrections (requested_at) where status = 'pending';
create index if not exists app_corrections_approved_idx
  on app_corrections (decided_at) where status = 'approved';

-- 'phone' added 19 Nov 2026: the office types a family's mobile from the
-- Students tab's Edit, written as an approved correction like the others so it
-- reaches the Corrections export. Students never request it themselves.
alter table app_corrections drop constraint if exists app_corrections_field_check;
alter table app_corrections add constraint app_corrections_field_check
  check (field in ('name', 'dob', 'class', 'stream', 'school', 'phone'));


-- --------------------------------------------------------- video overrides --
--
-- A video the office has changed on a chapter.
--
-- The teaching content lives in JSON files in the repo, and a deployed site
-- cannot write to its own files -- so an Upload button has nowhere to put
-- anything. Videos are YouTube links, not files, which makes them the one piece
-- of content that can be controlled from the control centre cheaply: this table
-- is consulted over the top of the file. The file stays the record of what was
-- reviewed; this is what the office has changed since.
--
-- A row with video_id NULL means "this chapter has no video", which is how a
-- bad video is taken down. Deleting the row restores the file's video.

create table if not exists content_video_overrides (
  bucket      text        not null,   -- '<class>|<stream>|<section>', as the question bank has it
  chapter     text        not null,
  video_id    text,                   -- 11-character YouTube id, or null to remove
  language    text,
  start_at    integer,                -- seconds into the video
  set_by      text        not null references admin_staff (staff_id),
  set_at      timestamptz not null default now(),
  primary key (bucket, chapter)
);


-- ------------------------------------------------------------- check-in --
--
-- Phase 2 is sat in the app, in a hall, under invigilators. A student is marked
-- present by scanning the code on the invigilator's screen with their own phone,
-- and the paper will not open for anyone who has not -- which is what stops the
-- paper being sat from home. Ruled 14 September 2026: the code ROTATES every 30
-- seconds, so a photograph sent to a friend is dead by the time it arrives. See
-- src/lib/exam/checkin.ts.

-- Who may run the desk at a centre for a paper. Ordinary staff accounts -- an
-- invigilator is a teacher account assigned here -- so nobody needs a new kind
-- of login, and every check-in they oversee is attributable to a named person.
-- An admin may run any desk without being assigned.
create table if not exists exam_invigilators (
  exam_paper_id bigint      not null references exam_papers (id),
  centre_code   text        not null,
  staff_id      text        not null references admin_staff (staff_id),
  assigned_at   timestamptz not null default now(),
  assigned_by   text        not null,
  primary key (exam_paper_id, centre_code, staff_id)
);

create index if not exists exam_invigilators_staff_idx on exam_invigilators (staff_id);

-- One row per student per paper: present, at which centre, when, how.
--
-- `centre_code` is where they SCANNED, which is usually but not always the
-- centre on their record. A child who turns up at the wrong hall is still
-- checked in -- refusing a fourteen-year-old at the door on exam morning is
-- worse than a flag on the office's board -- and the board shows the mismatch.
create table if not exists exam_checkins (
  uid           char(9)     not null references students (uid),
  exam_paper_id bigint      not null references exam_papers (id),
  centre_code   text        not null,
  checked_in_at timestamptz not null default now(),
  method        text        not null check (method in ('qr', 'code')),
  device_id     text,
  primary key (uid, exam_paper_id)
);

create index if not exists exam_checkins_centre_idx on exam_checkins (exam_paper_id, centre_code);

-- Every time a paper went out of view on the child's phone: another app opened,
-- the home screen, the camera, a call. Umar's ask, 2 Oct 2026 -- "a student who
-- keeps changing screens is looking something up". The invigilator's desk shows
-- the count and the time away while the paper runs; this table is the record
-- afterwards.
--
-- A FACT, not a verdict. A phone call from home leaves a row exactly like a
-- search does; what the rows mean is for the invigilator who was in the room.
--
-- The phone sends a row the moment the paper is hidden (back_at null -- "away
-- now" on the desk) and the same row again on return with back_at filled in. A
-- row that never gets its back_at is a child who left and did not come back
-- before the paper closed. Keyed on when it started, so a resend is harmless.
-- The phone's clock says when; the server's says when it heard (`heard_at`).
create table if not exists exam_away (
  uid           char(9)     not null references students (uid),
  exam_paper_id bigint      not null references exam_papers (id),
  left_at       timestamptz not null,
  back_at       timestamptz,
  -- 'hidden' (screen left / app in the background) or 'unfocused' (still on
  -- screen but something else had the keyboard: a split screen, a pop-up, the
  -- notification shade).
  how           text        not null check (how in ('hidden', 'unfocused')),
  heard_at      timestamptz not null default now(),
  primary key (uid, exam_paper_id, left_at)
);

create index if not exists exam_away_paper_idx on exam_away (exam_paper_id, uid);

-- Stars -- the invigilator's warnings, one paper at a time.
--
-- Umar's ask, 8 Oct 2026: a student caught at mischief is warned and given a
-- star, like a wanted level, up to three. What three stars leads to is not yet
-- decided; this only keeps the count, at which centre, and who set it last.
-- Every change is also written to admin_events (star_given / star_taken) with
-- the invigilator's name, so the history survives a star being taken back.
-- The student never sees it.
create table if not exists exam_stars (
  uid           char(9)     not null references students (uid),
  exam_paper_id bigint      not null references exam_papers (id),
  centre_code   text        not null,
  stars         smallint    not null check (stars between 0 and 3),
  updated_by    text        not null,
  updated_at    timestamptz not null default now(),
  primary key (uid, exam_paper_id)
);

-- "Open my account" -- a child already on the register asks the office to let
-- them in, from the phone they will use.
--
-- Two kinds of child need it, and before this table both could only be let in
-- with a password the office read out or printed on a sheet:
--
--   claim  no account yet, and the claim screen cannot check them -- no date of
--          birth on the register (994 on 14 Sep 2026), or one that does not
--          match what they remember.
--   reset  an account exists and they have forgotten the password.
--
-- The request carries the device that asked, exactly as app_registrations does,
-- so approval is the whole of it: the waiting phone notices and signs itself in
-- (src/lib/app/handoff.ts). Nobody has to pass a password to anybody. Printed
-- sheets do not scale to ten thousand children; a queue does.
--
-- What the office checks is what the child typed against what the register
-- says: the name, and a family phone number to ring when the two disagree.
create table if not exists app_account_requests (
  id             bigserial   primary key,
  uid            char(9)     not null references students (uid),
  kind           text        not null check (kind in ('claim', 'reset')),
  -- As typed on the phone. Never copied from the register: the difference
  -- between the two is the office's evidence.
  typed_name     text        not null,
  guardian_phone text,
  device_id      char(32)    not null,
  status         text        not null default 'pending'
                   check (status in ('pending', 'approved', 'rejected', 'withdrawn')),
  requested_at   timestamptz not null default now(),
  decided_at     timestamptz,
  decided_by     text        references admin_staff (staff_id),
  -- Shown to the child word for word when the request is turned down.
  reason         text,
  -- When the approved phone actually signed itself in. Set once, by the
  -- handoff; an approval that has been used cannot be used again.
  opened_at      timestamptz
);

create index if not exists app_account_requests_pending_idx
  on app_account_requests (requested_at) where status = 'pending';
create index if not exists app_account_requests_device_idx
  on app_account_requests (device_id, requested_at desc);
create unique index if not exists app_account_requests_one_per_device
  on app_account_requests (device_id) where status = 'pending';

-- The same one-time handoff for a registration. Before this, an approved
-- registration waited for the child to choose a password on the approved
-- screen; now the phone signs itself in and asks for the password afterwards.
alter table app_registrations add column if not exists opened_at timestamptz;

-- What the child typed beyond name and phone, so a claim can be checked against
-- the master workbook rather than taken on trust. Asked on the claim screen when
-- the register has no date of birth for them (Umar, 25 Sep 2026).
alter table app_account_requests add column if not exists father_name text;
-- DD-MM-YYYY as typed. For a child with no date of birth on the register this is
-- the only one anybody has; it is shown to the office, never written anywhere.
alter table app_account_requests add column if not exists typed_dob   text;
-- 'link' when the request came from the family's own signed link
-- (src/lib/app/join-link.ts, Umar 19 Dec 2026). Such an account opens with no
-- password to choose; null for every request typed by hand.
alter table app_account_requests add column if not exists via text;

-- The master workbook's Father / Guardian and Contact Number, per student.
--
-- The register (students) never carried them; they lived only in the workbook.
-- They are here for one job: to say whether an "open my account" request names
-- the same father and phone the school gave KIDS. Loaded by
-- scripts/load-guardians.ts from the master, which stays the source -- re-run it
-- after the master changes. Personal data; admin-only screens read it.
create table if not exists register_guardians (
  uid           char(9)     primary key references students (uid),
  guardian_name text,
  phone         text,
  loaded_at     timestamptz not null default now()
);

-- A question set being written in the control centre, before it is loaded.
--
-- Separate from exam_question_sets on purpose: a row THERE is a loaded set, and
-- a loaded set is what a child is handed the moment the paper opens. A set
-- typed one question at a time is half a paper for most of its life, so it
-- lives here until the office presses "Check and load", which runs the same
-- checks as scripts/load-question-set.ts and copies it across. Loading clears
-- the draft; editing a loaded set starts a new draft from it.
--
-- `items` holds the key beside each question ([{ q, options, answer, ... }]).
-- Admin-only screens read it; nothing a student or teacher calls touches it.
-- No foreign key to exam_papers: that table is created by
-- scripts/migrate-exam-phases.ts, which this file must not depend on.
create table if not exists exam_question_drafts (
  code           text        primary key,
  exam_paper_id  bigint      not null,
  items          jsonb       not null default '[]'::jsonb,
  updated_at     timestamptz not null default now(),
  updated_by     text        not null references admin_staff (staff_id)
);

-- The diagrams in a question set, as bytes.
--
-- In the database and not in the repository for the reason the questions are:
-- the repository is public. Served by /api/exam-image/<id> only once a paper
-- that uses the image has STARTED -- not at check-in -- (or to an admin, for the
-- editor), after which the CDN keeps a copy so nine thousand phones do not each
-- read it from here. The id is random, never derived from the picture, so it
-- cannot be guessed by somebody who has a copy of the diagram.
--
-- An image is never changed after upload -- a corrected diagram is a new image
-- with a new id -- which is what lets a phone and the CDN keep it for a year.
-- Images left behind by a deleted question are harmless and small.
create table if not exists exam_question_images (
  id           text        primary key check (id ~ '^[0-9a-f]{32}$'),
  mime         text        not null check (mime in ('image/png', 'image/jpeg', 'image/webp', 'image/gif')),
  bytes        bytea       not null,
  size         integer     not null,
  uploaded_by  text        not null references admin_staff (staff_id),
  uploaded_at  timestamptz not null default now()
);

-- Optional subjects, as July's written paper had them for XI and XII: English
-- & General Knowledge for everybody, then N subjects of the student's choosing.
-- `choice` is { optional: [subject names], choose: N }; a subject is the
-- `section` of its questions; null means everybody answers everything.
-- (exam_question_sets and attempts are created by the exam schema; these lines
-- only add a column to each, and do nothing on a second run.)
alter table exam_question_sets   add column if not exists choice jsonb;
alter table exam_question_drafts add column if not exists choice jsonb;
-- The subjects one student chose, fixed the moment they chose them. Their paper
-- -- what they are sent, what their answers are numbered against, what they are
-- marked on -- is the set cut down to these (src/lib/exam/papers.ts paperFor).
alter table attempts add column if not exists subjects jsonb;

-- Schools a new student may register at before any student sits there.
--
-- The school list (src/lib/app/registrations.ts listSchools) is otherwise read
-- from `students`, so a school with nobody on the register cannot be chosen,
-- and an approval there has no sibling UID to copy its first five digits from.
-- This row supplies both: the names, and the five-digit prefix that mintUid
-- copies. Once the first student is approved here, `students` carries the
-- school too and this row is only a duplicate the list collapses.
--
-- From 10 Nov 2026 the office adds, renames, moves and removes schools on the
-- Centres tab (src/lib/admin/schools.ts), not here. The rows below stay for a
-- fresh database. Each insert skips a school the office has since removed or
-- moved (its admin_events row), so re-running this file never puts it back;
-- a rename survives because the row still exists and the insert does nothing.
--
-- 2 Nov 2026, at the KIDS office's request: two new centres, Bawali (South 24
-- Parganas) and Chaitanyapur (Purba Medinipur). The first UID digit (8, 9) is
-- one no existing centre uses; centre codes follow CTR-21.
create table if not exists extra_schools (
  centre_code  text        not null,
  centre_name  text        not null,
  school_code  text        not null,
  school_name  text        not null,
  uid_prefix   char(5)     not null unique,
  added_at     timestamptz not null default now(),
  primary key (centre_code, school_code)
);

insert into extra_schools (centre_code, centre_name, school_code, school_name, uid_prefix)
select v.* from (values
  ('CTR-22', 'Bawali', 'SC-01', 'MIM Academy', '82201'),
  ('CTR-22', 'Bawali', 'SC-02', 'Bawali High School', '82202'),
  ('CTR-22', 'Bawali', 'SC-03', 'Sree Sarada Ramkrishna Balika Vidyapeeth', '82203'),
  ('CTR-22', 'Bawali', 'SC-04', 'Bheri Bhetkakhali Boys High School', '82204'),
  ('CTR-22', 'Bawali', 'SC-05', 'Bheri Bhetkakhali Girls High School', '82205'),
  ('CTR-22', 'Bawali', 'SC-06', 'Bawali Pallimongal High School', '82206'),
  ('CTR-22', 'Bawali', 'SC-07', 'Bawali Gangaprosad Vidyapith', '82207'),
  ('CTR-22', 'Bawali', 'SC-08', 'Alampur Siksha Niketan', '82208'),
  ('CTR-22', 'Bawali', 'SC-09', 'Paikpara High School', '82209'),
  ('CTR-23', 'Chaitanyapur', 'SC-01', 'Dwariberia High School', '92301'),
  ('CTR-23', 'Chaitanyapur', 'SC-02', 'Deulpota High School', '92302'),
  ('CTR-23', 'Chaitanyapur', 'SC-03', 'Dhekua High School', '92303'),
  ('CTR-23', 'Chaitanyapur', 'SC-04', 'Rampur Vivekananda Mission Vidyamandir', '92304')
) v (centre_code, centre_name, school_code, school_name, uid_prefix)
 where not exists (select 1 from admin_events e
                    where e.target_kind = 'school' and e.action in ('school_removed', 'school_moved')
                      and e.target_id = v.centre_code || '|' || v.school_code)
on conflict do nothing;

-- 10 Nov 2026, from Rizwan Sir via Umar: five Kharagpur (Paschim Medinipur)
-- schools, sitting at Kharagpur Azizia High School. Names are the office's
-- spelling. Media, for the paper on the day (students.medium, not this table):
-- Azizia Urdu, Hitakarini and Chhattishgarh Hindi, Mahakavi Telugu, Traffic
-- Bengali. CTR-24 follows CTR-23; the first digit 9 as Chaitanyapur, also in
-- Medinipur -- no student UID has 24 in digits two and three.
insert into extra_schools (centre_code, centre_name, school_code, school_name, uid_prefix)
select v.* from (values
  ('CTR-24', 'Kharagpur Azizia High School', 'SC-01', 'Kharagpur Azizia High School', '92401'),
  ('CTR-24', 'Kharagpur Azizia High School', 'SC-02', 'Kharagpur Hitakarini High School (H.S.)', '92402'),
  ('CTR-24', 'Kharagpur Azizia High School', 'SC-03', 'Kharagpur Traffic High School', '92403'),
  ('CTR-24', 'Kharagpur Azizia High School', 'SC-04', 'Mahakavi Gurajada Vidyalayam High School', '92404'),
  ('CTR-24', 'Kharagpur Azizia High School', 'SC-05', 'Chhattishgarh High School', '92405')
) v (centre_code, centre_name, school_code, school_name, uid_prefix)
 where not exists (select 1 from admin_events e
                    where e.target_kind = 'school' and e.action in ('school_removed', 'school_moved')
                      and e.target_id = v.centre_code || '|' || v.school_code)
on conflict do nothing;

-- 10 Nov 2026, via Umar: two Kolkata schools, centre at Arya Parishad
-- Vidyalaya. Sanghamitra Vidyalaya, S.E. Rly. Colony, Kolkata 700043; Kidderpore
-- Balika Vidyaayatan, 6/1 Fancy Market, Mansatala Lane, Kidderpore 700023.
-- Names are the office's spelling. Arya Parishad's own students sat at CTR-05
-- (Shri Jnan Bhaskar) in Phase 1 and are still filed there. CTR-25 follows
-- CTR-24; first digit 1 as the other Kolkata centres -- no student UID has 25
-- in digits two and three.
insert into extra_schools (centre_code, centre_name, school_code, school_name, uid_prefix)
select v.* from (values
  ('CTR-25', 'Arya Parishad Vidyalaya (H.S. Coed)', 'SC-01', 'Sanghamitra Vidyalaya (H.S.)', '12501'),
  ('CTR-25', 'Arya Parishad Vidyalaya (H.S. Coed)', 'SC-02', 'Kidderpore Balika Vidyaayatan (H.S.)', '12502')
) v (centre_code, centre_name, school_code, school_name, uid_prefix)
 where not exists (select 1 from admin_events e
                    where e.target_kind = 'school' and e.action in ('school_removed', 'school_moved')
                      and e.target_id = v.centre_code || '|' || v.school_code)
on conflict do nothing;

-- The office may correct an application or a claim before deciding it -- a
-- school's name typed where the child's should be, a wrong User ID -- once it
-- has rung the family (Umar, 3 Nov 2026). What the family first typed is kept
-- in `original`, written once on the first edit and never again, so a later
-- dispute can still be answered with what was actually submitted.
alter table app_registrations    add column if not exists original  jsonb;
alter table app_registrations    add column if not exists edited_at timestamptz;
alter table app_registrations    add column if not exists edited_by text references admin_staff (staff_id);
alter table app_account_requests add column if not exists original  jsonb;
alter table app_account_requests add column if not exists edited_at timestamptz;
alter table app_account_requests add column if not exists edited_by text references admin_staff (staff_id);

-- Staff, teachers and core members who want to see the app (Rizwan Sir's idea,
-- Umar's ruling, 9 Nov 2026). The class list on Register reads IX, X, XI, XII,
-- Other; "Other" files a GUEST application: a name, a phone number the office
-- can ring, and the class whose app they want to see. No date of birth (it only
-- tells children apart) and no school.
--
-- A guest is filed under KIDS Team (Demo) and approved as is_demo, so every
-- total, ranking, desk count and school list -- which already leave demo rows
-- out -- leaves them out too. `class` holds the class they see the app as.
alter table app_registrations alter column dob drop not null;
alter table app_registrations add column if not exists kind text not null default 'student'
  check (kind in ('student', 'guest'));
