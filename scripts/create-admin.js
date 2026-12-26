const readline = require('node:readline/promises');
const { stdin, stdout } = require('node:process');
const { Pool } = require('pg');
const { hashPassword, normalizeNickname, validatePassword } = require('../server/accounts');

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL must be configured');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1, connectionTimeoutMillis: 5000 });

function hiddenQuestion(label) {
  return new Promise((resolve, reject) => {
    if (!stdin.isTTY || typeof stdin.setRawMode !== 'function') return reject(new Error('Run this command in an interactive SSH terminal.'));
    stdout.write(label);
    let value = '';
    const finish = (error) => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.removeListener('data', onData);
      stdout.write('\n');
      if (error) reject(error); else resolve(value);
    };
    const onData = (chunk) => {
      for (const character of chunk.toString('utf8')) {
        if (character === '\u0003') return finish(new Error('Cancelled.'));
        if (character === '\r' || character === '\n') return finish();
        if (character === '\u007f' || character === '\b') value = [...value].slice(0, -1).join('');
        else if (character >= ' ') value += character;
      }
    };
    stdin.setRawMode(true);
    stdin.resume();
    stdin.on('data', onData);
  });
}

async function main() {
  const prompt = readline.createInterface({ input: stdin, output: stdout });
  const rawNickname = await prompt.question('Admin nickname (2-20 letters/numbers/_/-): ');
  prompt.close();
  const nickname = normalizeNickname(rawNickname);
  if (!nickname) throw new Error('Invalid nickname.');
  const password = await hiddenQuestion('Admin password (6-128 characters, input hidden): ');
  if (!validatePassword(password)) throw new Error('Password must be 6-128 characters.');
  const passwordHash = await hashPassword(password);
  const key = nickname.toLocaleLowerCase('en-US');
  const otherAdmin = await pool.query('SELECT nickname FROM users WHERE role = $1 AND nickname_key <> $2 LIMIT 1', ['admin', key]);
  if (otherAdmin.rowCount) throw new Error(`Only one administrator is allowed. Existing admin: ${otherAdmin.rows[0].nickname}`);
  const result = await pool.query(
    `INSERT INTO users (nickname, nickname_key, password_hash, role)
     VALUES ($1, $2, $3, 'admin')
     ON CONFLICT (nickname_key) DO UPDATE SET role = 'admin', password_hash = EXCLUDED.password_hash,
       disabled = false, updated_at = now()
     RETURNING nickname, role`,
    [nickname, key, passwordHash]
  );
  console.log(`Admin account ready: ${result.rows[0].nickname}`);
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; }).finally(() => pool.end());
