const RESET = '\x1b[0m';
const BOLD = '\x1b[1m';
const DIM = '\x1b[2m';
const RED = '\x1b[31m';
const GREEN = '\x1b[32m';
const YELLOW = '\x1b[33m';
const CYAN = '\x1b[36m';

const useColour = process.stdout.isTTY && !process.env.NO_COLOR;
const wrap = (code, s) => (useColour ? code + s + RESET : s);

export const c = {
  bold: (s) => wrap(BOLD, s),
  dim: (s) => wrap(DIM, s),
  red: (s) => wrap(RED, s),
  green: (s) => wrap(GREEN, s),
  yellow: (s) => wrap(YELLOW, s),
  cyan: (s) => wrap(CYAN, s),
};

export function statusBadge(status) {
  switch (status) {
    case 'PASS': return c.green('PASS');
    case 'FAIL': return c.red('FAIL');
    case 'WARN': return c.yellow('WARN');
    case 'SKIP': return c.yellow('SKIP');
    case 'ERROR': return c.red('ERROR');
    default: return status;
  }
}

export function printHeader(title) {
  const line = '─'.repeat(78);
  console.log('');
  console.log(c.bold(title));
  console.log(c.dim(line));
}

export function printSummary(rows) {
  const NAME_W = 30;
  const STATUS_W = 7;
  const DETAIL_W = 36;
  const top    = '┌' + '─'.repeat(NAME_W + 2) + '┬' + '─'.repeat(STATUS_W + 2) + '┬' + '─'.repeat(DETAIL_W + 2) + '┐';
  const mid    = '├' + '─'.repeat(NAME_W + 2) + '┼' + '─'.repeat(STATUS_W + 2) + '┼' + '─'.repeat(DETAIL_W + 2) + '┤';
  const bottom = '└' + '─'.repeat(NAME_W + 2) + '┴' + '─'.repeat(STATUS_W + 2) + '┴' + '─'.repeat(DETAIL_W + 2) + '┘';

  const truncate = (s, w) => {
    s = String(s ?? '');
    return s.length <= w ? s.padEnd(w) : s.slice(0, w - 1) + '…';
  };

  console.log('');
  console.log(top);
  console.log(`│ ${c.bold('Check'.padEnd(NAME_W))} │ ${c.bold('Result'.padEnd(STATUS_W))} │ ${c.bold('Detail'.padEnd(DETAIL_W))} │`);
  console.log(mid);
  for (const r of rows) {
    if (r.divider) { console.log(mid); continue; }
    const status = statusBadge(r.status).padEnd(STATUS_W + (useColour ? 9 : 0));
    console.log(`│ ${truncate(r.name, NAME_W)} │ ${status} │ ${truncate(r.detail, DETAIL_W)} │`);
  }
  console.log(bottom);
}
