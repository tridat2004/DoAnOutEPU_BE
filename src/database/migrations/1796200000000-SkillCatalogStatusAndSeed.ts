import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Skill catalog v2:
 *  - `status`: 'approved' (curated) or 'pending' (added by a user from a CV import, awaiting admin review).
 *  - `created_by`: who introduced a pending skill.
 *  - Seeds a broad set of common IT skills with aliases so CV import matches most real CVs.
 * Existing skills stay 'approved'. Seeding never overwrites an existing skill or alias.
 */
const SEED: [name: string, category: string, aliases: string[]][] = [
  // Backend
  ['Express', 'Backend', ['express.js', 'expressjs']],
  ['Spring Boot', 'Backend', ['spring', 'springboot', 'spring framework']],
  ['Django', 'Backend', []],
  ['Flask', 'Backend', []],
  ['.NET', 'Backend', ['dotnet', 'asp.net', 'asp.net core', '.net core']],
  ['C#', 'Backend', ['csharp', 'c sharp']],
  ['C++', 'Backend', ['cpp']],
  ['C', 'Backend', []],
  ['Go', 'Backend', ['golang']],
  ['PHP', 'Backend', []],
  ['Laravel', 'Backend', []],
  ['Ruby on Rails', 'Backend', ['rails', 'ruby']],
  ['Kotlin', 'Backend', []],
  ['Rust', 'Backend', []],
  ['GraphQL', 'Backend', []],
  ['REST API', 'Backend', ['rest', 'restful', 'restful api', 'rest apis']],
  ['gRPC', 'Backend', []],
  ['WebSocket', 'Backend', ['websockets', 'socket.io']],
  ['Microservices', 'Backend', ['microservice']],
  ['OAuth2', 'Backend', ['oauth', 'oauth 2.0']],
  ['JWT', 'Backend', ['json web token', 'jwt authentication']],
  ['Kafka', 'Backend', ['apache kafka']],
  ['RabbitMQ', 'Backend', ['rabbit mq']],
  ['TypeORM', 'Backend', []],
  ['Prisma', 'Backend', []],
  ['Hibernate', 'Backend', ['jpa']],
  // Frontend
  ['Next.js', 'Frontend', ['nextjs', 'next']],
  ['Vue.js', 'Frontend', ['vue', 'vuejs']],
  ['Nuxt', 'Frontend', ['nuxt.js', 'nuxtjs']],
  ['Angular', 'Frontend', ['angularjs']],
  ['Svelte', 'Frontend', []],
  ['React Native', 'Frontend', []],
  ['Redux', 'Frontend', ['redux toolkit', 'rtk']],
  ['Zustand', 'Frontend', []],
  ['TanStack Query', 'Frontend', ['react query', 'react-query']],
  ['Tailwind CSS', 'Frontend', ['tailwind', 'tailwindcss']],
  ['Bootstrap', 'Frontend', []],
  ['Sass', 'Frontend', ['scss']],
  ['Material UI', 'Frontend', ['mui', 'material-ui']],
  ['Ant Design', 'Frontend', ['antd']],
  ['Vite', 'Frontend', []],
  ['Webpack', 'Frontend', []],
  ['Responsive design', 'Frontend', ['responsive web design']],
  // Mobile
  ['Flutter', 'Mobile', []],
  ['Dart', 'Mobile', []],
  ['Swift', 'Mobile', ['swiftui']],
  ['Android', 'Mobile', ['android sdk']],
  ['iOS', 'Mobile', ['ios development']],
  // Data
  ['MySQL', 'Data', []],
  ['MongoDB', 'Data', ['mongo']],
  ['Redis', 'Data', []],
  ['Elasticsearch', 'Data', ['elastic search', 'elk']],
  ['SQL Server', 'Data', ['mssql', 'microsoft sql server']],
  ['Oracle', 'Data', ['oracle db']],
  ['SQLite', 'Data', []],
  ['Pandas', 'Data', []],
  ['NumPy', 'Data', ['numpy']],
  ['Apache Spark', 'Data', ['spark']],
  ['Airflow', 'Data', ['apache airflow']],
  ['ETL', 'Data', ['data pipeline', 'data pipelines']],
  ['Data analysis', 'Data', ['data analytics']],
  ['Power BI', 'Data', ['powerbi']],
  ['Tableau', 'Data', []],
  ['Excel', 'Data', ['microsoft excel']],
  // AI
  ['Machine learning', 'AI', ['ml']],
  ['Deep learning', 'AI', []],
  ['TensorFlow', 'AI', []],
  ['scikit-learn', 'AI', ['sklearn', 'scikit learn']],
  ['NLP', 'AI', ['natural language processing']],
  ['Computer vision', 'AI', []],
  ['LLM', 'AI', ['large language model', 'large language models', 'llms']],
  ['Prompt engineering', 'AI', []],
  ['LangChain', 'AI', []],
  ['RAG', 'AI', ['retrieval augmented generation', 'retrieval-augmented generation']],
  // DevOps
  ['Kubernetes', 'DevOps', ['k8s']],
  ['AWS', 'DevOps', ['amazon web services']],
  ['Azure', 'DevOps', ['microsoft azure']],
  ['Google Cloud', 'DevOps', ['gcp', 'google cloud platform']],
  ['CI/CD', 'DevOps', ['cicd', 'ci cd', 'continuous integration']],
  ['GitHub Actions', 'DevOps', ['github action']],
  ['GitLab CI', 'DevOps', ['gitlab ci/cd', 'gitlab-ci']],
  ['Jenkins', 'DevOps', []],
  ['Terraform', 'DevOps', []],
  ['Ansible', 'DevOps', []],
  ['Nginx', 'DevOps', []],
  ['Linux', 'DevOps', ['ubuntu', 'unix']],
  ['Git', 'DevOps', ['github', 'gitlab', 'version control']],
  ['Bash', 'DevOps', ['shell scripting', 'shell script', 'shell']],
  ['Monitoring', 'DevOps', ['prometheus', 'grafana']],
  // QA
  ['Jest', 'QA', []],
  ['Cypress', 'QA', []],
  ['Playwright', 'QA', []],
  ['Selenium', 'QA', []],
  ['Postman', 'QA', []],
  ['Unit testing', 'QA', ['unit test', 'unit tests']],
  ['Test automation', 'QA', ['automation testing', 'automated testing']],
  ['JUnit', 'QA', []],
  ['Pytest', 'QA', []],
  // Design
  ['UX design', 'Design', ['ux', 'user experience']],
  ['Wireframing', 'Design', ['wireframe', 'prototyping']],
  ['Photoshop', 'Design', ['adobe photoshop']],
  ['Illustrator', 'Design', ['adobe illustrator']],
  // Other / process
  ['Agile', 'Other', ['scrum', 'kanban']],
  ['Jira', 'Other', []],
  ['Project management', 'Other', ['project manager']],
  ['Technical writing', 'Other', ['documentation']],
  ['Code review', 'Other', []],
  ['System design', 'Other', ['software architecture', 'system architecture']],
  ['Design patterns', 'Other', ['oop', 'object-oriented programming', 'solid']],
  ['Data structures and algorithms', 'Other', ['dsa', 'algorithms', 'data structures']],
];

export class SkillCatalogStatusAndSeed1796200000000 implements MigrationInterface {
  name = 'SkillCatalogStatusAndSeed1796200000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE skills
        ADD COLUMN status varchar(10) NOT NULL DEFAULT 'approved' CHECK (status IN ('approved','pending')),
        ADD COLUMN created_by uuid REFERENCES users(id) ON DELETE SET NULL,
        ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();
      CREATE INDEX idx_skills_status ON skills(status) WHERE status = 'pending';
    `);
    for (const [name, category, aliases] of SEED) {
      await q.query('INSERT INTO skills(name, category) VALUES ($1, $2) ON CONFLICT DO NOTHING', [
        name,
        category,
      ]);
      const [skill] = (await q.query('SELECT id FROM skills WHERE lower(name) = lower($1)', [
        name,
      ])) as { id: string }[];
      for (const alias of new Set([name.toLowerCase(), ...aliases])) {
        await q.query(
          'INSERT INTO skill_aliases(alias, skill_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
          [alias, skill.id],
        );
      }
    }
  }

  public async down(q: QueryRunner): Promise<void> {
    // Seeded skills may already be referenced by profiles, so they are kept; only the columns go.
    await q.query(`
      DROP INDEX IF EXISTS idx_skills_status;
      ALTER TABLE skills DROP COLUMN created_at, DROP COLUMN created_by, DROP COLUMN status;
    `);
  }
}
