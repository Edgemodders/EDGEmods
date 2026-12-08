// The release check's report, in the workflow's summary and the command's output. Plain words for the modder.

import { formatBytes } from '@edgemodders/edgemods-format';
import type { CheckResult, StepResult } from './checks.js';
import { KIND_LABELS, type ContentKind } from './contents.js';

const ICON: Record<StepResult['status'], string> = { pass: '✅', fail: '❌', skip: '⏸️' };

export function renderReport(result: CheckResult): string {
  const lines: string[] = [];
  const name = result.mod ? escape(`${result.mod.name} ${result.mod.version}`) : 'this mod';
  if (result.ok) lines.push(`## ✅ ${name} passed the EDGEmods release check`, '', 'The release shows on the website once this result is recorded there.');
  else if (result.incomplete) lines.push(`## ⏸️ The release check for ${name} could not finish`, '', 'Nothing was recorded; it runs again later.');
  else lines.push(`## ❌ ${name} did not pass the EDGEmods release check`, '', 'The website keeps showing the release before it, or, for a new mod, takes its page down until a release passes. Fix the problems below and make a new release.');
  lines.push('');

  for (const step of result.steps) {
    lines.push(`### ${ICON[step.status]} ${step.title}`);
    const errors = step.issues.filter((i) => i.level === 'error');
    const warnings = step.issues.filter((i) => i.level === 'warning');
    for (const i of errors) lines.push(`- **Problem:** ${escape(i.message)}${i.path ? ` <sub>(${escape(i.path)})</sub>` : ''}`);
    for (const i of warnings) lines.push(`- Advice: ${escape(i.message)}${i.path ? ` <sub>(${escape(i.path)})</sub>` : ''}`);
    for (const n of step.notes) lines.push(`- ${escape(n)}`);
    lines.push('');
  }

  if (result.downloads.length) {
    lines.push('### What the downloads contain', '', '| File | Size | Contents | Scan | SHA-256 |', '|---|---|---|---|---|');
    for (const d of result.downloads) {
      const kinds = Object.entries(d.contents.kinds)
        .map(([k, n]) => `${n} ${KIND_LABELS[k as ContentKind]}`)
        .join('; ');
      const scan = d.scan ? (d.scan.clean ? `${d.scan.scanner}: clean` : `${d.scan.scanner}: **${escape(d.scan.findings.join(', '))}**`) : 'not scanned';
      lines.push(`| ${escape(d.name)} | ${formatBytes(d.size)} | ${escape(kinds)} | ${scan} | \`${d.sha256.slice(0, 16)}…\` |`);
    }
    const runsCode = result.downloads.filter((d) => d.contents.runsCode.length);
    if (runsCode.length) {
      lines.push('', 'Some files run code with the player\'s permissions, which is normal for game plugins. The mod page tells players.');
    }
    lines.push('');
  }
  return lines.join('\n');
}

/** Text from a mod's repository goes into the comment; keep it from becoming markup or mentions. */
function escape(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/[\\`*_{}[\]|]/g, (c) => `\\${c}`)
    .replace(/@/g, '@​')
    .replace(/\r?\n/g, ' ');
}
