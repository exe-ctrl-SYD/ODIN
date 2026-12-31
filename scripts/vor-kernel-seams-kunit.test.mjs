// @target: /scripts/vor-kernel-seams-kunit.test.mjs | @lang: javascript | @theory: Linux Kernel Cross-Subsystem Seams & Gjallarhorn KUnit/kselftest Circuits
// @intent: Verify kernel seams (EXPORT_SYMBOL*, SYSCALL_DEFINE*, UAPI ioctl/sysfs/procfs/netlink, ops tables, Kconfig/Makefile), link-assisted ksym matching, secret exclusion, Gjallarhorn KUnit/kselftest circuit selection, Kconfig/Makefile M0 escalation, and dual-locale byte parity.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const rootDir = path.resolve(import.meta.dirname, '..');
const cliPath = path.join(rootDir, 'scripts/odin-cli.mjs');
const corePkgUrl = pathToFileURL(path.join(rootDir, 'packages/core/dist/index.js')).href;
const storePkgUrl = pathToFileURL(path.join(rootDir, 'packages/core-store-json/dist/index.js')).href;
const mcpPkgUrl = pathToFileURL(path.join(rootDir, 'packages/mcp/dist/index.js')).href;

const corePkg = await import(corePkgUrl);
const storePkg = await import(storePkgUrl);
const mcpPkg = await import(mcpPkgUrl);
const { persistVorIndexToVault } = await import(pathToFileURL(path.join(rootDir, 'scripts/index-self-vault.mjs')).href);

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

function buildKernelSeamsFixture(dir) {
  writeFile(
    path.join(dir, 'include/linux/sched_core.h'),
    `#ifndef _LINUX_SCHED_CORE_H
#define _LINUX_SCHED_CORE_H
#define SCHED_IOCTL_PING _IOW('s', 1, int)
#define EXPORT_SYMBOL_TEMPLATE(x) EXPORT_SYMBOL(x)
extern int sched_enqueue(int pid);
#endif
`,
  );
  writeFile(
    path.join(dir, 'core/sched_core.c'),
    `/* SPDX-License-Identifier: GPL-2.0 */
#include <linux/sched_core.h>

/* EXPORT_SYMBOL_GPL(commented_out_should_not_emit) */

static long sched_ioctl(struct file *filp, unsigned int cmd, unsigned long arg)
{
\treturn 0;
}

static const struct file_operations sched_fops = {
\t.unlocked_ioctl = sched_ioctl,
};

DEVICE_ATTR_RO(sched_stats);

int sched_enqueue(int pid)
{
#ifdef CONFIG_SCHED_EXT
\treturn pid + 1;
#endif
\treturn pid;
}
EXPORT_SYMBOL_GPL(sched_enqueue);

SYSCALL_DEFINE2(sched_yield_ext, int, flags, unsigned long, arg)
{
\treturn sched_enqueue(flags);
}

static int sched_init(void)
{
\tproc_create("sched_debug", 0444, NULL, &sched_fops);
\tgenl_register_family(&sched_nl_family);
\treturn 0;
}
`,
  );
  writeFile(
    path.join(dir, 'core/Kconfig'),
    `config SCHED_EXT
\tbool "Extensible scheduler"
\tdepends on SMP
\tselect SCHED_CORE
`,
  );
  writeFile(
    path.join(dir, 'core/Makefile'),
    `obj-$(CONFIG_SCHED_EXT) += sched_core.o
`,
  );
  writeFile(
    path.join(dir, 'core/sched_kunit_test.c'),
    `#include <linux/sched_core.h>
static void test_sched_enqueue(struct kunit *test)
{
#ifdef CONFIG_SCHED_EXT
\tsched_enqueue(1);
#endif
}
static struct kunit_case sched_cases[] = {
\tKUNIT_CASE(test_sched_enqueue),
\t{}
};
`,
  );

  writeFile(
    path.join(dir, 'drivers/my_drv.c'),
    `#include <linux/sched_core.h>

int drv_kick(int pid)
{
\tvoid *fn = symbol_get(sched_enqueue);
\tvoid *missing = symbol_get(missing_ksym);
\tif (IS_ENABLED(CONFIG_SCHED_EXT) && (fn || missing))
\t\treturn sched_enqueue(pid);
\treturn 0;
}
`,
  );
  writeFile(
    path.join(dir, 'drivers/Kconfig'),
    `config MY_DRV
\ttristate "Demo driver"
\tdepends on SCHED_EXT
`,
  );
  writeFile(
    path.join(dir, 'drivers/Makefile'),
    `obj-$(CONFIG_MY_DRV) += my_drv.o
`,
  );
  // Secret file that must NEVER be opened or persisted
  writeFile(path.join(dir, '.env'), 'SECRET_KEY=supersecret\n');
}

test('VorKernelSeams #1: EXPORT_SYMBOL*, SYSCALL, UAPI, ops tables, Kconfig/Makefile, link-assisted ksym matching, and secret exclusion', () => {
  const repo = makeTempDir('odin-kern-seams-');
  const tmpData = makeTempDir('odin-kern-data-');
  try {
    buildKernelSeamsFixture(repo);

    persistVorIndexToVault({
      repoRoot: repo,
      dataDir: tmpData,
      workspaceId: 'kern-seams',
      scope: 'subsys_core',
      serviceBox: 'core',
      includeRoots: ['core', 'include'],
      includeTests: true,
    });
    persistVorIndexToVault({
      repoRoot: repo,
      dataDir: tmpData,
      workspaceId: 'kern-seams',
      scope: 'subsys_drv',
      serviceBox: 'drivers',
      includeRoots: ['drivers'],
      followIncludes: true,
    });

    const out = execFileSync(
      process.execPath,
      [
        '--max-old-space-size=96',
        '--max-semi-space-size=2',
        cliPath,
        'seams',
        '--vault', 'kern-seams',
        '--data-dir', tmpData,
        '--json',
      ],
      { encoding: 'utf8', cwd: rootDir },
    );
    const report = JSON.parse(out);

    assert.ok(!out.includes('supersecret'), 'secret .env values must never appear in seam report');
    assert.ok(!report.unmatchedWaysIn.some((u) => u.seam.key.includes('commented_out_should_not_emit')), 'commented-out EXPORT_SYMBOL must not emit');
    assert.ok(!report.unmatchedWaysIn.some((u) => u.seam.key === 'ksym:x'), 'LK-004: #define EXPORT_SYMBOL(x) macro template must not emit ksym:x');

    // ksym match (both direct symbol_get and link-assisted C call)
    assert.ok(
      report.matchedConnections.some(
        (m) => m.channel === 'ksym' && m.seamKey === 'ksym:sched_enqueue' && m.outScope === 'subsys-drv' && m.inScope === 'subsys-core',
      ),
      'expected ksym:sched_enqueue match from subsys-drv -> subsys-core',
    );
    assert.ok(
      report.crossServiceLinks.some((l) => l.relationshipType === 'uses_ksym'),
      'expected uses_ksym crossServiceLink',
    );
    assert.ok(
      report.unmatchedWaysOut.some((u) => u.seam.key === 'ksym:missing_ksym'),
      'expected unmatched ksym:missing_ksym in unmatchedWaysOut',
    );

    // Syscalls, UAPI endpoints, ops tables
    assert.ok(report.exposedSyscalls.some((s) => s.key === 'syscall:sched_yield_ext'));
    assert.ok(report.exposedUapiEndpoints.some((u) => u.key === 'uapi:ioctl:SCHED_IOCTL_PING'));
    assert.ok(report.exposedUapiEndpoints.some((u) => u.key === 'uapi:ioctl:sched_ioctl'));
    assert.ok(report.exposedUapiEndpoints.some((u) => u.key === 'uapi:sysfs:sched_stats'));
    assert.ok(report.exposedUapiEndpoints.some((u) => u.key === 'uapi:procfs:sched_debug'));
    assert.ok(report.exposedUapiEndpoints.some((u) => u.key === 'uapi:netlink:sched_nl_family'));
    assert.ok(report.registeredOpsTables.some((o) => o.key === 'ops:file_operations:sched_fops'));

    // Shared Kconfig spanning both scopes + Kconfig + Makefile
    const schedExt = report.sharedKconfigSymbols.find((b) => b.key === 'kconfig:CONFIG_SCHED_EXT');
    assert.ok(schedExt, 'expected shared kconfig:CONFIG_SCHED_EXT bucket');
    assert.ok(schedExt.scopes.includes('subsys-core') && schedExt.scopes.includes('subsys-drv'));
    assert.ok(schedExt.occurrences.some((o) => o.file.endsWith('Kconfig')));
    assert.ok(schedExt.occurrences.some((o) => o.file.endsWith('Makefile')));

    // KUnit test file skipped by default, included with --include-tests
    assert.ok(report.summary.skippedTestCards >= 1, 'expected KUnit test card skipped by default');
    const outWithTests = execFileSync(
      process.execPath,
      [
        '--max-old-space-size=96',
        '--max-semi-space-size=2',
        cliPath,
        'seams',
        '--vault', 'kern-seams',
        '--data-dir', tmpData,
        '--include-tests',
        '--json',
      ],
      { encoding: 'utf8', cwd: rootDir },
    );
    const reportWithTests = JSON.parse(outWithTests);
    assert.equal(reportWithTests.summary.skippedTestCards, 0);

    // Human-readable report check
    const textOut = execFileSync(
      process.execPath,
      [
        '--max-old-space-size=96',
        '--max-semi-space-size=2',
        cliPath,
        'seams',
        '--vault', 'kern-seams',
        '--data-dir', tmpData,
      ],
      { encoding: 'utf8', cwd: rootDir },
    );
    assert.ok(textOut.includes('Kernel Syscalls:'));
    assert.ok(textOut.includes('Kernel UAPI Endpoints:'));
    assert.ok(textOut.includes('Kernel Ops Tables:'));
    assert.ok(textOut.includes('Kconfig Symbols:'));
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(tmpData, { recursive: true, force: true });
  }
});

test('VorKernelSeams #2: Gjallarhorn KUnit & kselftest circuits and Kconfig/Makefile M0 escalation', () => {
  const repo = makeTempDir('odin-kern-gjallar-');
  try {
    writeFile(path.join(repo, 'subsys_a/core.h'), '#ifndef _A_H\n#define _A_H\nint a_compute(int x);\n#endif\n');
    writeFile(path.join(repo, 'subsys_a/core.c'), '#include "core.h"\nint a_compute(int x) { return x + 1; }\n');
    writeFile(
      path.join(repo, 'subsys_a/core_kunit_test.c'),
      '#include "core.h"\nstatic void test_a(struct kunit *t) { a_compute(1); }\nstatic struct kunit_case c[] = { KUNIT_CASE(test_a), {} };\n',
    );
    writeFile(
      path.join(repo, 'subsys_a/tests/helper-kunit.h'),
      '#ifndef _HELPER_KUNIT_H\n#define _HELPER_KUNIT_H\nstatic inline void kunit_helper(void) {}\n#endif\n',
    );
    writeFile(path.join(repo, 'subsys_a/Kconfig'), 'config SUBSYS_A\n\tbool "A"\n');
    writeFile(path.join(repo, 'subsys_a/Makefile'), 'obj-$(CONFIG_SUBSYS_A) += core.o\n');

    writeFile(path.join(repo, 'subsys_b/other.h'), '#ifndef _B_H\n#define _B_H\nint b_compute(int x);\n#endif\n');
    writeFile(path.join(repo, 'subsys_b/other.c'), '#include "other.h"\nint b_compute(int x) { return x + 2; }\n');
    writeFile(
      path.join(repo, 'subsys_b/other-test.c'),
      '#include "other.h"\nstatic void test_b(struct kunit *t) { b_compute(2); }\nstatic struct kunit_case c[] = { KUNIT_CASE(test_b), {} };\n',
    );

    writeFile(path.join(repo, 'mm/vm_alloc.h'), '#ifndef _VM_H\n#define _VM_H\nint vm_alloc_page(int n);\n#endif\n');
    writeFile(path.join(repo, 'mm/vm_alloc.c'), '#include "vm_alloc.h"\nint vm_alloc_page(int n) { return n; }\n');
    writeFile(
      path.join(repo, 'tools/testing/selftests/mm/mm_vm_test.c'),
      '#include "../../../../mm/vm_alloc.h"\nint main(void) { return vm_alloc_page(1); }\n',
    );

    const res = storePkg.indexRepositoryWithVor({
      repoRoot: repo,
      includeRoots: ['subsys_a', 'subsys_b', 'mm', 'tools/testing/selftests/mm'],
      includeTests: true,
    });
    const world = res.engine.store.getWorld('default');
    const obsCtx = { observer: 'creator:test', role: 'creator', actingForCreator: true };

    // 1. subsys_a/core.c selects ONLY kunit:subsys_a
    const planA = mcpPkg.soundGjallarhornPlan(world, obsCtx, {
      changedPaths: ['subsys_a/core.c'],
    });
    assert.equal(planA.ok, true);
    assert.equal(planA.mode, 'PARTIAL_CIRCUITS');
    assert.deepEqual(
      planA.selectedCircuits.map((c) => c.id),
      ['kunit:subsys_a'],
    );
    assert.ok(planA.allCircuits.some((c) => c.id === 'kunit:subsys_a/tests'), 'LK-009: *-kunit.h headers must group into kunit:* circuit');
    assert.ok(planA.huginn.proofChains.length >= 1, 'expected A* proof chain to KUnit test');
    assert.ok(planA.lotoFooter.includes('MASTER CHECK:'));

    // 2. mm/vm_alloc.c selects ONLY kselftest:mm
    const planMm = mcpPkg.soundGjallarhornPlan(world, obsCtx, {
      changedPaths: ['mm/vm_alloc.c'],
    });
    assert.equal(planMm.ok, true);
    assert.equal(planMm.mode, 'PARTIAL_CIRCUITS');
    assert.deepEqual(
      planMm.selectedCircuits.map((c) => c.id),
      ['kselftest:mm'],
    );

    // 3. Kconfig and Makefile escalate fail-closed to M0:master
    const planKcfg = mcpPkg.soundGjallarhornPlan(world, obsCtx, {
      changedPaths: ['subsys_a/Kconfig'],
    });
    assert.equal(planKcfg.ok, true);
    assert.equal(planKcfg.mode, 'MAIN_BUS_ESCALATION');
    assert.equal(planKcfg.escalatedToMaster, true);
    assert.ok(planKcfg.reasons.some((r) => r.includes('CONFIG_FILE:subsys_a/Kconfig')));

    const planMk = mcpPkg.soundGjallarhornPlan(world, obsCtx, {
      changedPaths: ['subsys_a/Makefile'],
    });
    assert.equal(planMk.ok, true);
    assert.equal(planMk.mode, 'MAIN_BUS_ESCALATION');
    assert.equal(planMk.escalatedToMaster, true);
    assert.ok(planMk.reasons.some((r) => r.includes('CONFIG_FILE:subsys_a/Makefile')));
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('VorKernelSeams #3: LC_ALL=C vs LC_ALL=tr_TR.UTF-8 dual-locale byte parity on kernel seams', () => {
  const cSample = `
#define IOCTL_INIT_INDEX _IO('i', 1)
static long InitIoctl(void) { return 0; }
static const struct file_operations init_fops = { .unlocked_ioctl = InitIoctl };
int InitIndex(void) { return IS_ENABLED(CONFIG_INIT_INDEX); }
EXPORT_SYMBOL(InitIndex);
`;
  const kcfgSample = `config INIT_INDEX\n\tbool "Init"\n\tdepends on SMP\n`;
  const script = `
    import { extractSeamsFromSource, extractSeamsFromConfig, analyzeCrossServiceSeams } from ${JSON.stringify(storePkgUrl)};
    const s1 = extractSeamsFromSource('core/InitIndex.c', ${JSON.stringify(cSample)}, 'kern');
    const s2 = extractSeamsFromConfig('core/Kconfig', ${JSON.stringify(kcfgSample)}, 'kern');
    const report = analyzeCrossServiceSeams({
      cards: [
        { id: 'c1', nuid: 'c1', title: 'InitIndex.c', type: 'MOD', sig: 'MOD', fields: { file_path: 'core/InitIndex.c', repo_scope: 'kern', seams: s1 } },
        { id: 'c2', nuid: 'c2', title: 'Kconfig', type: 'MOD', sig: 'MOD', fields: { file_path: 'core/Kconfig', repo_scope: 'kern', seams: s2 } },
      ],
    });
    process.stdout.write(JSON.stringify({ s1, s2, report }));
  `;
  const runWithLocale = (locale) =>
    execFileSync(process.execPath, ['--input-type=module', '-e', script], {
      encoding: 'utf8',
      env: { ...process.env, LC_ALL: locale, LANG: locale },
    });

  const outC = runWithLocale('C');
  const outTr = runWithLocale('tr_TR.UTF-8');
  assert.equal(outC, outTr, 'Kernel seam extraction and analysis must be byte-identical across C and tr_TR.UTF-8 locales');
});
