import React from 'react';
import { Layout } from '../components/Layout.js';
import { Card } from '../components/Card.js';

export const title = 'Environment Variables (.env) - react-html Demo';
export const description = 'Auto-loading .env files and passing custom env files in react-html';

export default function EnvPage() {
  const foo = process.env.foo ?? '(not set)';

  return (
    <Layout title={title} description={description} currentPath="/env.html">
      <h1>Environment Variables (.env)</h1>
      <p className="subtitle">
        <code>react-html</code> automatically loads <code>.env</code> from your project root when present, or a custom file via <code>--env &lt;file&gt;</code>.
      </p>

      <div className="grid">
        <Card title="Auto-Loaded .env" icon="📄">
          <p>
            Value of <code>process.env.foo</code> from <code>example/.env</code>:
          </p>
          <p style={{ marginTop: '0.75rem', fontFamily: 'monospace', color: '#38bdf8' }}>
            foo = {foo}
          </p>
        </Card>

        <Card title="Custom Env File (CLI)" icon="⚙️">
          <p>
            Pass a different env file at build or dev time:
          </p>
          <p style={{ marginTop: '0.75rem', fontFamily: 'monospace', fontSize: '0.9rem' }}>
            react-html build --env .env.production
          </p>
        </Card>

        <Card title="Programmatic API" icon="🧩">
          <p>
            Configure <code>envFile</code> in <code>build()</code> or <code>createEngine()</code>:
          </p>
          <p style={{ marginTop: '0.75rem', fontFamily: 'monospace', fontSize: '0.9rem' }}>
            {`build({ envFile: '.env.staging' })`}
          </p>
        </Card>
      </div>
    </Layout>
  );
}
