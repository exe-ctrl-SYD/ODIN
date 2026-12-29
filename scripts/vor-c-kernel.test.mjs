// @target: /scripts/vor-c-kernel.test.mjs | @lang: javascript | @theory: Linux-Kernel C/Header Vor Extraction & Dual-Locale Determinism
// @intent: Verify C (.c) and Header (.h) kernel-grade Vor extraction: #ifdef brace-depth snapshotting, kernel macros (SYSCALL_DEFINE, EXPORT_SYMBOL_GPL, DEFINE_PER_CPU, TRACE_EVENT, module_init), ops vtable call edges, KUnit test detection, demand-pulled --follow-includes BFS, giant #define cap under 96 MB heap, and LC_ALL=C vs tr_TR.UTF-8 byte parity.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const rootDir = path.resolve(import.meta.dirname, '..');
const cliPath = path.join(rootDir, 'scripts/odin-cli.mjs');
const storePkgUrl = pathToFileURL(path.join(rootDir, 'packages/core-store-json/dist/index.js')).href;
const storePkg = await import(storePkgUrl);

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

function buildKernelFixture(dir) {
  writeFile(
    path.join(dir, 'include/linux/types_mini.h'),
    `/* SPDX-License-Identifier: GPL-2.0 */
#ifndef _LINUX_TYPES_MINI_H
#define _LINUX_TYPES_MINI_H

typedef unsigned long my_u64_t;
typedef int (*my_cb_t)(int code);
typedef struct { unsigned int val; } anon_cap_t;

#endif
`,
  );

  writeFile(
    path.join(dir, 'include/linux/unused_giant.h'),
    `#ifndef _LINUX_UNUSED_GIANT_H
#define _LINUX_UNUSED_GIANT_H
#define UNUSED_MAGIC 0xdeadbeef
int unused_giant_fn(void);
#endif
`,
  );

  writeFile(
    path.join(dir, 'include/linux/my_subsys.h'),
    `/* SPDX-License-Identifier: GPL-2.0 */
#ifndef _LINUX_MY_SUBSYS_H
#define _LINUX_MY_SUBSYS_H

#include <linux/types_mini.h>

#define MY_SUBSYS_VERSION 42
#define if(cond, ...) (cond)
#define inline inline __attribute__((always_inline))
#define X(v) (v)
#define MY_SUBSYS_ROUND(x, a) \\
\t((x) + ((a) - 1))

enum my_subsys_state {
\tSUBSYS_IDLE = 0,
\tSUBSYS_ACTIVE = 1,
\tSUBSYS_FAULT = 2,
};

struct my_subsys_ctx {
\tmy_u64_t flags;
\tenum my_subsys_state state;
\tint refcount;
};

struct my_subsys_ops {
\tint (*open)(struct my_subsys_ctx *ctx);
\tint (*dispatch)(struct my_subsys_ctx *ctx, int cmd);
};

typedef struct my_subsys_node {
\tint id;
\tstruct my_subsys_node *next;
} my_subsys_node_t;

extern int core_dispatch(struct my_subsys_ctx *ctx, int cmd);
extern int demo_open(struct my_subsys_ctx *ctx);

/**
 * my_subsys_is_ready - check whether context is active
 * @ctx: subsystem context
 */
static inline int my_subsys_is_ready(const struct my_subsys_ctx *ctx)
{
\treturn ctx && ctx->state == SUBSYS_ACTIVE;
}

#endif
`,
  );

  writeFile(
    path.join(dir, 'subsys/core.c'),
    `/* SPDX-License-Identifier: GPL-2.0 */
/* @intent: Core dispatch logic for synthetic kernel subsystem */
#include <linux/my_subsys.h>

#define CORE_DEFAULT_CMD 7

DEFINE_PER_CPU(int, core_cpu_counter);
TRACE_EVENT(subsys_dispatch,
\tTP_PROTO(int cmd),
\tTP_ARGS(cmd)
);

static __always_inline int
helper_validate_cmd(int cmd)
{
\tif (cmd < 0)
\t\treturn -1;
\treturn cmd;
}

static int __init
subsys_core_init(void)
{
\treturn 0;
}

static int
core_branchy_check(int flag)
{
#ifdef CONFIG_DEBUG
\tif (flag > 1) {
#else
\tif (flag > 0) {
#endif
\t\treturn helper_validate_cmd(flag);
\t}
\treturn 0;
}

/**
 * core_dispatch - validate and run a subsystem command
 * @ctx: target context
 * @cmd: command opcode
 *
 * Return: 0 on success or negative errno.
 */
int
core_dispatch(struct my_subsys_ctx *ctx, int cmd)
{
\tint v = core_branchy_check(cmd);
\tif (!my_subsys_is_ready(ctx))
\t\treturn -1;
\tif (v == 0)
\t\treturn 0;
\treturn helper_validate_cmd(v);
}
EXPORT_SYMBOL_GPL(core_dispatch);

SYSCALL_DEFINE3(demo_op,
\tint, fd,
\tint, cmd,
\tunsigned long, arg)
{
\tstruct my_subsys_ctx ctx = { 0 };
\treturn core_dispatch(&ctx, cmd);
}

int after_ifdef_symbol(int x)
{
\treturn core_branchy_check(x);
}

module_init(subsys_core_init);
`,
  );

  writeFile(
    path.join(dir, 'subsys/ops_impl.c'),
    `/* SPDX-License-Identifier: GPL-2.0 */
#include <linux/my_subsys.h>

int demo_open(struct my_subsys_ctx *ctx)
{
\treturn core_dispatch(ctx, 1);
}

static const struct my_subsys_ops demo_ops = {
\t.open = demo_open,
\t.dispatch = core_dispatch,
};

int ops_trigger_open(struct my_subsys_ctx *ctx)
{
\treturn demo_open(ctx);
}
`,
  );

  writeFile(
    path.join(dir, 'subsys/dyn_loader.c'),
    `/* SPDX-License-Identifier: GPL-2.0 */
#include <linux/my_subsys.h>

int load_optional_backend(const char *name)
{
\treturn request_module(name);
}
`,
  );

  writeFile(
    path.join(dir, 'subsys/subsys_kunit_test.c'),
    `/* SPDX-License-Identifier: GPL-2.0 */
#include <linux/my_subsys.h>

static void test_demo_dispatch(struct kunit *test)
{
\tstruct my_subsys_ctx ctx = { .state = SUBSYS_ACTIVE };
\tint rc = core_dispatch(&ctx, 3);
\tKUNIT_EXPECT_EQ(test, rc, 0);
}

static struct kunit_case subsys_test_cases[] = {
\tKUNIT_CASE(test_demo_dispatch),
\t{}
};

static struct kunit_suite subsys_test_suite = {
\t.name = "subsys",
\t.test_cases = subsys_test_cases,
};
kunit_test_suite(subsys_test_suite);
`,
  );
}

test('VorCKernel #1: Linux-idiom C/H extraction, #ifdef brace snapshot, ops vtables, macros, KUnit, dynamic suspect', () => {
  const repo = makeTempDir('odin-vor-c-');
  try {
    buildKernelFixture(repo);
    const res = storePkg.indexRepositoryWithVor({
      repoRoot: repo,
      includeRoots: ['include', 'subsys'],
      scope: 'kern',
    });

    const header = res.files.find((f) => f.relPath === 'include/linux/my_subsys.h');
    assert.ok(header, 'header should be indexed');
    assert.ok(!header.symbols.some((s) => s.name === '_LINUX_MY_SUBSYS_H'), 'empty include guard must be skipped');
    assert.ok(header.symbols.some((s) => s.name === 'MY_SUBSYS_VERSION' && s.kind === 'const'));
    assert.ok(!header.symbols.some((s) => s.name === 'if' || s.name === 'inline' || s.name === 'X'), 'LK-008: C keywords and 1-char #define macros must not emit symbols');
    assert.ok(header.symbols.some((s) => s.name === 'MY_SUBSYS_ROUND' && s.kind === 'function'));
    assert.ok(header.symbols.some((s) => s.name === 'my_subsys_state' && s.kind === 'enum'));
    const ctxStruct = header.symbols.find((s) => s.name === 'my_subsys_ctx');
    assert.ok(ctxStruct && ctxStruct.kind === 'type');
    assert.ok(ctxStruct.membersPreview.includes('flags'));
    assert.ok(ctxStruct.membersPreview.includes('state'));
    const tdNode = header.symbols.find((s) => s.name === 'my_subsys_node_t');
    assert.ok(tdNode && tdNode.kind === 'type');
    assert.ok(header.symbols.some((s) => s.name === 'my_subsys_is_ready' && s.exported === true));
    // Extern header prototypes must NOT emit duplicate empty TEC cards, but must be in localExports
    assert.ok(!header.symbols.some((s) => s.name === 'core_dispatch'), 'header prototype must not duplicate TEC card');
    assert.ok(header.localExports.includes('core_dispatch'), 'header prototype must appear in localExports');

    const typesMini = res.files.find((f) => f.relPath === 'include/linux/types_mini.h');
    assert.ok(typesMini.symbols.some((s) => s.name === 'my_u64_t' && s.kind === 'type'));
    assert.ok(typesMini.symbols.some((s) => s.name === 'my_cb_t' && s.kind === 'type'));
    assert.ok(typesMini.symbols.some((s) => s.name === 'anon_cap_t' && s.kind === 'type'), 'single-line anonymous typedef struct (like capability.h:24) must preserve name');

    const core = res.files.find((f) => f.relPath === 'subsys/core.c');
    assert.ok(core, 'core.c should be indexed');
    const coreDispatchSym = core.symbols.find((s) => s.name === 'core_dispatch');
    assert.ok(coreDispatchSym && coreDispatchSym.docSummary && !coreDispatchSym.docSummary.includes('@ctx:'), 'LK-012: kernel-doc @arg: lines must be stripped');
    assert.ok(!core.dynamicSuspect, '#ifdef CONFIG_DEBUG alone must NOT mark dynamicSuspect');
    assert.ok(core.intentSummary.includes('Core dispatch logic'));
    assert.ok(core.symbols.some((s) => s.name === 'core_cpu_counter' && s.kind === 'const'));
    assert.ok(core.symbols.some((s) => s.name === 'trace_subsys_dispatch' && s.kind === 'const'));
    assert.ok(core.symbols.some((s) => s.name === 'subsys_core_init' && s.exported === true), 'module_init must mark exported');
    assert.ok(core.symbols.some((s) => s.name === 'core_dispatch' && s.exported === true), 'EXPORT_SYMBOL_GPL must mark exported');
    const syscallSym = core.symbols.find((s) => s.name === 'sys_demo_op');
    assert.ok(syscallSym && syscallSym.kind === 'function' && syscallSym.exported === true);
    assert.ok(syscallSym.calls.includes('core_dispatch'));
    assert.ok(core.symbols.some((s) => s.name === 'after_ifdef_symbol'), '#ifdef/#else brace snapshot must preserve later symbols');
    assert.ok(!core.symbols.some((s) => s.name === 'if' || s.name === 'for' || s.name === 'while'), 'control flow must not become function cards');

    const opsFile = res.files.find((f) => f.relPath === 'subsys/ops_impl.c');
    const demoOps = opsFile.symbols.find((s) => s.name === 'demo_ops');
    assert.ok(demoOps && demoOps.kind === 'const');
    assert.ok(demoOps.constTableSummary.includes('open: demo_open'));
    assert.ok(demoOps.constTableSummary.includes('dispatch: core_dispatch'));
    assert.ok(demoOps.calls.includes('demo_open'));
    assert.ok(demoOps.calls.includes('core_dispatch'));

    const cardByNuid = new Map(res.cards.map((c) => [c.nuid, c]));
    const demoOpsCard = res.cards.find((c) => c.fields?.symbol_name === 'demo_ops');
    const demoOpenCard = res.cards.find((c) => c.fields?.symbol_name === 'demo_open');
    const coreDispatchCard = res.cards.find((c) => c.fields?.symbol_name === 'core_dispatch');
    assert.ok(demoOpsCard && demoOpenCard && coreDispatchCard);
    assert.ok(
      res.links.some((l) => l.sourceNuid === demoOpsCard.nuid && l.targetNuid === demoOpenCard.nuid && l.relationshipType === 'calls'),
      'ops vtable must link calls -> demo_open',
    );
    assert.ok(
      res.links.some((l) => l.sourceNuid === demoOpsCard.nuid && l.targetNuid === coreDispatchCard.nuid && l.relationshipType === 'calls'),
      'ops vtable must link calls -> core_dispatch',
    );
    assert.ok(
      res.links.some((l) => l.sourceNuid === demoOpenCard.nuid && l.targetNuid === coreDispatchCard.nuid && l.relationshipType === 'calls'),
      'cross-file C call via header prototype must resolve to core_dispatch implementation',
    );

    const dynFile = res.files.find((f) => f.relPath === 'subsys/dyn_loader.c');
    assert.equal(dynFile.dynamicSuspect, true, 'request_module must flag dynamicSuspect');
    assert.ok(dynFile.dynamicReasons.includes('dynamic_symbol'));

    const kunitFile = res.files.find((f) => f.relPath === 'subsys/subsys_kunit_test.c');
    assert.equal(kunitFile.isTestFile, true);
    const kunitSym = kunitFile.symbols.find((s) => s.name === 'test_demo_dispatch');
    assert.ok(kunitSym && kunitSym.kind === 'test');
    const kunitCard = res.cards.find((c) => c.fields?.symbol_name === 'test_demo_dispatch');
    assert.ok(
      res.links.some((l) => l.sourceNuid === kunitCard.nuid && l.targetNuid === coreDispatchCard.nuid && l.relationshipType === 'tests'),
      'KUnit test must emit tests edge to core_dispatch',
    );
    assert.ok(cardByNuid.size > 0);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('VorCKernel #2: --follow-includes demand-pulls transitive headers without indexing unreferenced headers, and CLI persists cleanly', () => {
  const repo = makeTempDir('odin-vor-c-inc-');
  const tmpData = makeTempDir('odin-vor-c-data-');
  try {
    buildKernelFixture(repo);
    const res = storePkg.indexRepositoryWithVor({
      repoRoot: repo,
      includeRoots: ['subsys'],
      followIncludes: true,
      scope: 'subsys',
    });
    const indexedPaths = res.files.map((f) => f.relPath);
    assert.ok(indexedPaths.includes('include/linux/my_subsys.h'), 'direct #include header must be demand-pulled');
    assert.ok(indexedPaths.includes('include/linux/types_mini.h'), 'transitive depth-2 #include header must be demand-pulled');
    assert.ok(!indexedPaths.includes('include/linux/unused_giant.h'), 'unreferenced header must NOT be indexed');

    const coreCard = res.cards.find((c) => c.fields?.file_path === 'subsys/core.c' && c.sig === 'MOD');
    const hdrCard = res.cards.find((c) => c.fields?.file_path === 'include/linux/my_subsys.h' && c.sig === 'MOD');
    assert.ok(
      res.links.some((l) => l.sourceNuid === coreCard.nuid && l.targetNuid === hdrCard.nuid && l.relationshipType === 'imports'),
      'core.c must link imports -> my_subsys.h',
    );

    // End-to-end CLI persist
    const out = execFileSync(
      process.execPath,
      [
        '--max-old-space-size=96',
        '--max-semi-space-size=2',
        cliPath,
        'index-repo',
        '--repo', repo,
        '--include-roots', 'subsys',
        '--follow-includes',
        '--vault', 'test-c',
        '--data-dir', tmpData,
      ],
      { encoding: 'utf8', cwd: rootDir },
    );
    const parsed = JSON.parse(out);
    assert.equal(parsed.ok, true);
    assert.ok(parsed.fileCount >= 6);
    assert.ok(fs.existsSync(parsed.vaultPath), 'persisted vault file must exist');
    const vault = storePkg.loadWorldVaultFromDisk(parsed.vaultPath);
    assert.ok(!vault.cards.some((c) => c.nuid.startsWith('ODIN-SYS-')), 'external C repo must not leak ODIN-SYS cards');
    assert.ok(vault.cards.some((c) => c.fields?.file_path === 'include/linux/my_subsys.h' && c.sig === 'MOD'));
    assert.ok(vault.cards.some((c) => c.fields?.file_path === 'include/linux/types_mini.h' && c.sig === 'MOD'));
    assert.ok(!vault.cards.some((c) => c.fields?.file_path === 'include/linux/unused_giant.h'));
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(tmpData, { recursive: true, force: true });
  }
});

test('VorCKernel #3: giant #define register header cap (<=128) and 150-file C stress stays under 96 MB heap', () => {
  const repo = makeTempDir('odin-vor-c-stress-');
  try {
    const regLines = ['#ifndef _LINUX_REGS_H', '#define _LINUX_REGS_H'];
    for (let i = 0; i < 1500; i += 1) {
      regLines.push(`#define REG_${String(i).padStart(4, '0')} 0x${i.toString(16)}`);
    }
    regLines.push('#endif');
    writeFile(path.join(repo, 'include/linux/regs.h'), `${regLines.join('\n')}\n`);

    for (let i = 0; i < 149; i += 1) {
      writeFile(
        path.join(repo, `drivers/mod_${String(i).padStart(3, '0')}.c`),
        `#include <linux/regs.h>\nint mod_${i}_init(int x)\n{\n\treturn x + ${i};\n}\nEXPORT_SYMBOL(mod_${i}_init);\n`,
      );
    }

    const res = storePkg.indexRepositoryWithVor({
      repoRoot: repo,
      includeRoots: ['include', 'drivers'],
      maxFiles: 200,
    });
    assert.equal(res.fileCount, 150);
    const regHeader = res.files.find((f) => f.relPath === 'include/linux/regs.h');
    assert.ok(regHeader, 'regs.h must be indexed');
    assert.ok(regHeader.symbols.length <= 128, `expected <= 128 symbols on regs.h, got ${regHeader.symbols.length}`);
    assert.ok(regHeader.symbols.length <= 32, `expected <= 32 object #define consts on regs.h, got ${regHeader.symbols.length}`);

    // LK-003: mega .c file with 160 functions must not truncate at 128
    const megaLines = [];
    for (let i = 0; i < 160; i += 1) {
      megaLines.push(`int mega_fn_${i}(int v) { return v + ${i}; }`);
    }
    const megaAst = storePkg.extractCFileAst('kernel/sched/mega.c', megaLines.join('\n'));
    assert.equal(megaAst.symbols.length, 160, 'LK-003: .c source cap must allow >128 functions (up to 512)');

    const heapUsedMb = process.memoryUsage().heapUsed / (1024 * 1024);
    assert.ok(heapUsedMb < 85, `expected heapUsed < 85 MB, got ${heapUsedMb.toFixed(1)} MB`);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('VorCKernel #4: LC_ALL=C vs LC_ALL=tr_TR.UTF-8 byte-identical extraction parity', () => {
  const sample = `/* SPDX-License-Identifier: GPL-2.0 */
#include <linux/InitHeader.h>
#define IS_ENABLED(x) ((x) != 0)
int InitIndex(int IoctlInit)
{
\treturn IS_ENABLED(IoctlInit);
}
EXPORT_SYMBOL(InitIndex);
`;
  const script = `
    import { extractCFileAst } from ${JSON.stringify(storePkgUrl)};
    const out = extractCFileAst('subsys/InitTest.c', ${JSON.stringify(sample)});
    process.stdout.write(JSON.stringify(out));
  `;
  const runWithLocale = (locale) =>
    execFileSync(process.execPath, ['--input-type=module', '-e', script], {
      encoding: 'utf8',
      env: { ...process.env, LC_ALL: locale, LANG: locale },
    });

  const outC = runWithLocale('C');
  const outTr = runWithLocale('tr_TR.UTF-8');
  assert.equal(outC, outTr, 'C/H extraction JSON must be byte-identical across C and tr_TR.UTF-8 locales');
});

test('VorCKernel #5: skips C/H files in excluded folders during walk and --follow-includes unless overridden (sealed/secrets stay blocked)', () => {
  const repo = makeTempDir('odin-vor-c-excludes-');
  try {
    writeFile(
      path.join(repo, 'subsys/main.c'),
      '#include "target/generated.h"\n#include "build/auto.h"\n#include "secrets/key.h"\nint subsys_main(void) { return target_helper() + build_helper(); }\n',
    );
    writeFile(path.join(repo, 'subsys/target/sub.c'), 'int sub_target_fn(void) { return 1; }\n');
    writeFile(path.join(repo, 'subsys/build/sub.c'), 'int sub_build_fn(void) { return 2; }\n');
    writeFile(path.join(repo, 'include/target/generated.h'), 'static inline int target_helper(void) { return 10; }\n');
    writeFile(path.join(repo, 'include/build/auto.h'), 'static inline int build_helper(void) { return 20; }\n');
    writeFile(path.join(repo, 'include/secrets/key.h'), 'static inline int secret_helper(void) { return 99; }\n');
    writeFile(path.join(repo, 'ODIN-sealed/sealed.c'), 'int sealed_c_fn(void) { return 100; }\n');

    const defaultRes = storePkg.indexRepositoryWithVor({
      repoRoot: repo,
      includeRoots: ['subsys'],
      followIncludes: true,
      includeSearchPaths: ['include'],
      scope: 'subsys',
    });
    const defaultPaths = defaultRes.files.map((f) => f.relPath);
    assert.deepEqual(defaultPaths, ['subsys/main.c'], 'Default walk + --follow-includes must skip target, build, and secrets headers');
    assert.ok(defaultRes.skippedExcludedDirs.includes('include/target'));
    assert.ok(defaultRes.skippedExcludedDirs.includes('include/build'));
    assert.ok(!defaultRes.skippedExcludedDirs.some((d) => d.includes('secrets') || d.includes('ODIN-sealed')));

    const overrideRes = storePkg.indexRepositoryWithVor({
      repoRoot: repo,
      includeRoots: ['subsys'],
      includeExcludedDirs: ['target', 'build', 'secrets', 'ODIN-sealed'],
      followIncludes: true,
      includeSearchPaths: ['include'],
      scope: 'subsys',
    });
    const overridePaths = overrideRes.files.map((f) => f.relPath);
    assert.ok(overridePaths.includes('subsys/main.c'));
    assert.ok(overridePaths.includes('subsys/target/sub.c'));
    assert.ok(overridePaths.includes('subsys/build/sub.c'));
    assert.ok(overridePaths.includes('include/target/generated.h'));
    assert.ok(overridePaths.includes('include/build/auto.h'));
    assert.ok(!overridePaths.includes('include/secrets/key.h'), 'secrets must remain blocked even with override');
    assert.ok(!overridePaths.includes('ODIN-sealed/sealed.c'), 'ODIN-sealed must remain blocked even with override');
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});
