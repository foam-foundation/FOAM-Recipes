#!/usr/bin/env node
// FOAM type check: one command.
//   node check.js          regenerate the types, run the style rules and the type check
//   node check.js --hook   same, as a Claude Code PostToolUse hook (reads the hook JSON on stdin)
// Settings live in foam-check.config.json (next to this file):
//   app      the app folder (holds foam3/ and pom.js), relative to this folder
//   package  the package prefix the style rules apply to
//   sources  the folders to type-check, relative to the app folder
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');

const here = __dirname;
const cfg  = JSON.parse(fs.readFileSync(path.join(here, 'foam-check.config.json'), 'utf8'));
const app  = path.resolve(here, cfg.app);
const dirs = cfg.sources.map(s => path.resolve(app, s));
const hook = process.argv.includes('--hook');
const STYLE = /: (property has no class|argument has no type|import has no type|DAO import does not say)/;

let edited = '';
if ( hook ) {
  let input = {};
  try { input = JSON.parse(fs.readFileSync(0, 'utf8')); } catch (e) {}
  edited = (input.tool_input && input.tool_input.file_path) || (input.tool_response && input.tool_response.filePath) || '';
  // Only model files inside the checked folders matter.
  if ( ! edited.endsWith('.js') || ! dirs.some(d => edited.startsWith(d + path.sep)) ) process.exit(0);
}

const fail = text => {
  if ( hook ) { console.error(`FOAM type check failed after editing ${edited}. Fix these:\n${text}`); process.exit(2); }
  console.log(text); process.exit(1);
};

// 1. Types from the live models (also prints the style report).
const gen = spawnSync(process.execPath, [path.join(here, 'gen-types.js')], {
  cwd: here, encoding: 'utf8',
  env: { ...process.env, FOAM_APP: app, FOAM_DTS_OUT: 'app.d.ts', FOAM_STYLE: cfg.package }
});
const out = (gen.stdout || '') + (gen.stderr || '');
if ( gen.status !== 0 ) fail('The models did not load.\n' + out.split('\n').slice(-25).join('\n'));

const problems = [];
const lines = out.split('\n');
const at = lines.findIndex(l => l.startsWith('FOAM assertions failed'));
if ( at >= 0 ) { let end = at + 1; while ( end < lines.length && lines[end].startsWith('  ') ) end++; problems.push(lines.slice(at, end).join('\n')); }
const style = lines.filter(l => STYLE.test(l));
if ( style.length ) problems.push('Style rules broken:\n' + style.join('\n'));

// 2. Type check. The tsconfig is written from the config, so there is one place to edit.
const rel = p => path.relative(here, p).split(path.sep).join('/');
fs.writeFileSync(path.join(here, 'tsconfig.check.json'), JSON.stringify({
  compilerOptions: { allowJs: true, checkJs: true, noEmit: true, strict: false, target: 'es2022', lib: ['es2022', 'dom'], types: [] },
  include: ['app.d.ts', ...dirs.map(d => rel(d) + '/**/*.js')]
}, null, 2) + '\n');
const tsc = spawnSync(path.join(here, 'node_modules', '.bin', 'tsc'), ['-p', 'tsconfig.check.json'], { cwd: here, encoding: 'utf8' });
if ( tsc.error ) fail('TypeScript is not installed. Run "npm install" in ' + here);
if ( tsc.status !== 0 ) problems.push('Type errors:\n' + ((tsc.stdout || '') + (tsc.stderr || '')).trim().split('\n').slice(0, 40).join('\n'));

if ( problems.length ) fail(problems.join('\n'));
if ( ! hook ) console.log(`FOAM type check: 0 problems (${cfg.package})`);
