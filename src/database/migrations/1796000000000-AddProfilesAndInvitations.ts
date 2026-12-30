import { MigrationInterface, QueryRunner } from 'typeorm';
export class AddProfilesAndInvitations1796000000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE skills (id uuid PRIMARY KEY DEFAULT uuid_generate_v4(), name varchar(100) NOT NULL, category varchar(60) NOT NULL DEFAULT 'Other'); CREATE UNIQUE INDEX uq_skill_name ON skills(lower(name));
      CREATE TABLE skill_aliases (alias varchar(100) PRIMARY KEY, skill_id uuid NOT NULL REFERENCES skills(id) ON DELETE CASCADE);
      CREATE TABLE user_profiles (user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, bio text NOT NULL DEFAULT '', availability_hours int NOT NULL DEFAULT 40 CHECK (availability_hours BETWEEN 0 AND 168), version int NOT NULL DEFAULT 0);
      ALTER TABLE user_skills ADD COLUMN catalog_id uuid REFERENCES skills(id), ADD COLUMN source varchar(20) NOT NULL DEFAULT 'self';`);
    const catalog: [string, string, string[]][] = [
      ['React', 'Frontend', ['reactjs', 'react.js']],
      ['TypeScript', 'Frontend', ['ts']],
      ['JavaScript', 'Frontend', ['js']],
      ['Node.js', 'Backend', ['node', 'nodejs']],
      ['Python', 'Backend', []],
      ['FastAPI', 'Backend', []],
      ['NestJS', 'Backend', ['nest.js']],
      ['SQL', 'Data', []],
      ['PostgreSQL', 'Data', ['postgres']],
      ['Docker', 'DevOps', []],
      ['Figma', 'Design', []],
      ['UI design', 'Design', ['ui']],
      ['PyTorch', 'AI', []],
      ['PySpark', 'Data', []],
      ['HTML', 'Frontend', []],
      ['CSS', 'Frontend', []],
      ['Java', 'Backend', []],
      ['Testing', 'QA', []],
    ];
    for (const [name, category, aliases] of catalog) {
      const [skill] = (await q.query(
        'INSERT INTO skills(name,category) VALUES ($1,$2) RETURNING id',
        [name, category],
      )) as { id: string }[];
      for (const alias of [name.toLowerCase(), ...aliases])
        await q.query('INSERT INTO skill_aliases(alias,skill_id) VALUES ($1,$2)', [
          alias,
          skill.id,
        ]);
    }
    await q.query(`INSERT INTO skills(name) SELECT DISTINCT lower(trim(us.skill_name)) FROM user_skills us WHERE trim(us.skill_name)<>'' AND NOT EXISTS (SELECT 1 FROM skill_aliases a WHERE a.alias=lower(trim(us.skill_name))) ON CONFLICT DO NOTHING;
      INSERT INTO skill_aliases(alias,skill_id) SELECT lower(name),id FROM skills ON CONFLICT DO NOTHING;
      UPDATE user_skills us SET catalog_id=a.skill_id FROM skill_aliases a WHERE a.alias=lower(trim(us.skill_name));
      CREATE TABLE project_invitations (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(), project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        email varchar(255) NOT NULL, role_id uuid NOT NULL REFERENCES roles(id), invited_by uuid NOT NULL REFERENCES users(id),
        token_hash varchar(64) NOT NULL UNIQUE, proposed_skills jsonb NOT NULL DEFAULT '[]',
        created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL,
        accepted_at timestamptz, revoked_at timestamptz, delivery_status varchar(20) NOT NULL DEFAULT 'pending'
      ); CREATE INDEX idx_invitation_project ON project_invitations(project_id, created_at DESC);`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query(
      'DROP TABLE project_invitations; ALTER TABLE user_skills DROP COLUMN catalog_id, DROP COLUMN source; DROP TABLE user_profiles; DROP TABLE skill_aliases; DROP TABLE skills;',
    );
  }
}
