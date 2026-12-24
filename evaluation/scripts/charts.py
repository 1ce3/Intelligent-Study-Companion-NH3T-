"""Draws charts/*.png from the saved result files only.   python scripts/charts.py   (needs matplotlib)"""
import json, os
import matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.colors import LinearSegmentedColormap
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
J = lambda l, f: json.load(open(f'{R}/results/{l}/{f}', encoding='utf8'))
JL = lambda l, f: [json.loads(x) for x in open(f'{R}/results/{l}/{f}', encoding='utf8') if x.strip()]
BLUE, ORANGE, AQUA, INK, MUTE, GRID = '#257de0', '#f47230', '#00b894', '#191919', '#666666', '#e3e3e3'
plt.rcParams.update({'font.family': 'DejaVu Sans', 'font.size': 10, 'axes.edgecolor': GRID, 'axes.labelcolor': MUTE, 'xtick.color': MUTE, 'ytick.color': INK, 'text.color': INK, 'axes.spines.top': False, 'axes.spines.right': False, 'axes.titlelocation': 'left', 'axes.titlesize': 11.5, 'axes.titleweight': 'bold'})
def save(fig, name): fig.savefig(f'{R}/charts/{name}.png', dpi=200, bbox_inches='tight', facecolor='white'); plt.close(fig)
def bars(ax, rows, labels, colors, names, xlabel):
    """rows: list of groups, each a list of wilson dicts (or None); horizontal bars with 95% intervals."""
    k = len(names); h = 0.72 / k
    for gi, g in enumerate(rows):
        for i, w in enumerate(g):
            if not w: continue
            y = gi + (i - (k - 1) / 2) * h
            ax.barh(y, w['pct'], height=h * 0.86, color=colors[i], label=names[i] if gi == 0 else None)
            ax.plot([w['lo'], w['hi']], [y, y], color=INK, lw=1.1)
            ax.text(102, y, f"{w['k']}/{w['n']}", va='center', fontsize=8.5, color=INK)
    ax.set_yticks(range(len(rows)), labels); ax.invert_yaxis(); ax.set_xlim(0, 112); ax.set_xticks(range(0, 101, 20), [f'{x}%' for x in range(0, 101, 20)])
    ax.xaxis.grid(True, color=GRID, lw=0.8); ax.set_axisbelow(True); ax.tick_params(length=0); ax.set_xlabel(xlabel)

A0, A1 = J('baseline', 'answers_summary.json'), J('after', 'answers_summary.json'); a0, a1 = A0['all'], A1['all']
T0, T1 = J('baseline', 'tools_summary.json'), J('after', 'tools_summary.json')
# 1 answers by system
fig, ax = plt.subplots(figsize=(7.4, 3.6)); C = [BLUE, ORANGE, AQUA, '#8a8a8a']
sys = [a0['app'], a1['app'], a0['plain_doc'], a0['plain']]
bars(ax, [[s['by_category'][c] for s in sys] for c in ('single', 'multi', 'injection')] + [[s['correct_answerable'] for s in sys]], ['one passage', 'several passages', 'file with hidden\ninstructions', 'all answerable'], C, ['app before', 'app after', 'same model + files pasted in', 'same model alone'], 'correct answers (black line: 95% interval; k/n at the right)')
ax.set_title('Correct answers to questions that the files can answer'); ax.legend(frameon=False, fontsize=8.5, loc='upper center', bbox_to_anchor=(0.45, -0.17), ncol=4); save(fig, '01_answers_correct')
# 2 tools recall
fig, ax = plt.subplots(figsize=(7.4, 3.9)); t0, t1 = T0['all'], T1['all']; N = ['quiz', 'flashcards', 'roadmap', 'visual', 'map']
bars(ax, [[t0['per_tool'][n]['recall'], t1['per_tool'][n]['recall']] for n in N] + [[t0['needs_tool'], t1['needs_tool']], [t0['no_tool_wanted_none_made'], t1['no_tool_wanted_none_made']]], ['quiz', 'flashcards', 'roadmap', 'drawing / chart', 'topic map', 'all requests', 'no tool wanted:\nnone made'], [BLUE, ORANGE], ['before', 'after'], 'right outcome in the chat stream (95% interval; k/n at the right)')
ax.set_title('Does asking in chat create the right thing?'); ax.legend(frameon=False, fontsize=9, loc='upper center', bbox_to_anchor=(0.45, -0.15), ncol=2); save(fig, '02_tools_recall')
# 3 confusion matrices
L = ['quiz', 'flashcards', 'roadmap', 'visual', 'map', 'none']; cm = LinearSegmentedColormap.from_list('b', ['#ffffff', '#9cc6f5', BLUE, '#123f73'])
fig, axs = plt.subplots(1, 2, figsize=(7.6, 3.6), sharey=True)
for ax, t, name in zip(axs, (t0, t1), ('before', 'after')):
    m = [[t['confusion'][a][b] for b in L] for a in L]; rel = [[v / max(1, sum(r)) for v in r] for r in m]
    ax.imshow(rel, cmap=cm, vmin=0, vmax=1)
    for i in range(6):
        for j in range(6):
            if m[i][j]: ax.text(j, i, m[i][j], ha='center', va='center', color='white' if rel[i][j] > 0.45 else INK, fontsize=9.5)
    ax.set_xticks(range(6), L, rotation=35, ha='right'); ax.set_yticks(range(6), L); ax.tick_params(length=0); ax.set_xlabel('what the chat created'); ax.set_title(f'{name} (n = {sum(map(sum, m))})')
    for s in ax.spines.values(): s.set_visible(False)
axs[0].set_ylabel('what the student asked for'); fig.tight_layout(); save(fig, '03_tools_confusion')
# 4 causes
def causes(t):
    c = {}
    for d in t['causes'].values():
        for k, v in d.items(): c[k] = c.get(k, 0) + v
    return c
c0, c1 = causes(t0), causes(t1); keys = sorted(set(c0) | set(c1), key=lambda k: -(c0.get(k, 0) * 100 + c1.get(k, 0)))
fig, ax = plt.subplots(figsize=(7.4, 0.62 * len(keys) + 1.1))
for i, k in enumerate(keys):
    for d, c, col in ((-0.18, c0, BLUE), (0.18, c1, ORANGE)):
        ax.barh(i + d, c.get(k, 0), height=0.31, color=col, label=('before' if d < 0 else 'after') if i == 0 else None); ax.text(c.get(k, 0) + 0.25, i + d, c.get(k, 0), va='center', fontsize=9)
import textwrap
ax.set_yticks(range(len(keys)), [textwrap.fill(k, 34) for k in keys]); ax.invert_yaxis(); ax.set_xlabel(f"number of wrong outcomes (out of {t0['overall_right']['n']} messages, first run)"); ax.xaxis.grid(True, color=GRID, lw=0.8); ax.set_axisbelow(True); ax.tick_params(length=0)
ax.set_title('Why chat requests went wrong'); ax.legend(frameon=False, loc='lower right'); save(fig, '04_tools_causes')
# 5 roadmap order
S = J('baseline', 'algorithms_summary.json'); b = S['roadmap']['broken_edges']; u, e = S['roadmap']['unmastered_edges'], S['roadmap']['edges']
rows = [('topological sort (Kahn)', b['kahn'] / e), ('app priority list', b['ranked_unmastered'] / u), ('weakest topic first', b['naive_weakest_first'] / u), ('order of input', b['naive_input_unmastered'] / u)]
fig, ax = plt.subplots(figsize=(7.4, 2.3)); ax.barh([r[0] for r in rows], [100 * r[1] for r in rows], height=0.5, color=BLUE)
for i, r in enumerate(rows): ax.text(100 * r[1] + 0.8, i, f'{100 * r[1]:.1f}%', va='center', fontsize=9.5)
ax.invert_yaxis(); ax.set_xlim(0, 60); ax.set_xticks(range(0, 61, 20), ['0%', '20%', '40%', '60%']); ax.xaxis.grid(True, color=GRID, lw=0.8); ax.set_axisbelow(True); ax.tick_params(length=0)
ax.set_xlabel(f'prerequisite pairs in the wrong order ({S["cases"]} random roadmaps;\nKahn: all {e:,} pairs, others: the {u:,} pairs whose prerequisite is not mastered)'); ax.set_title('Roadmap: prerequisite listed after the topic that needs it'); save(fig, '05_roadmap_order')
# 6 runtime
rt = S['runtime']; fig, axs = plt.subplots(1, 2, figsize=(7.6, 3), sharey=True)
axs[0].plot([r['lessons'] for r in rt['planner']], [r['app_ms'] for r in rt['planner']], color=BLUE, lw=2, marker='o', label='app planner'); axs[0].plot([r['lessons'] for r in rt['planner']], [r['edf_ms'] for r in rt['planner']], color=ORANGE, lw=2, marker='s', label='simple baseline (EDF)')
axs[1].plot([r['topics'] for r in rt['roadmap']], [r['app_ms'] for r in rt['roadmap']], color=BLUE, lw=2, marker='o')
for ax, t, x in zip(axs, ('Weekly planner', 'Roadmap ranker'), ('lessons in the roadmaps', 'topics')): ax.set_xscale('log'); ax.set_yscale('log'); ax.set_title(t); ax.set_xlabel(x); ax.grid(True, color=GRID, lw=0.8); ax.tick_params(length=0, which='both')
axs[0].set_ylabel('median time, ms (25 runs)'); axs[0].legend(frameon=False, fontsize=8.5); fig.tight_layout(); save(fig, '06_runtime')
# 7 latency
fig, axs = plt.subplots(1, 2, figsize=(7.6, 2.9), sharey=True); LT = [('before', J('baseline', 'latency.json'), BLUE), ('after', J('after', 'latency.json'), ORANGE)]
for ax, key, t in zip(axs, ('ttft_ms', 'total_ms'), ('Time to the first words', 'Time to the complete answer')):
    for name, d, col in LT:
        v = sorted(r[key] / 1000 for r in d['rows'] if not r['error'] and r['ttft_ms']); ax.step(v, [100 * (i + 1) / len(v) for i in range(len(v))], where='post', color=col, lw=2, ls='-' if name == 'before' else '--', label=f'{name} (n = {len(v)})')
    ax.set_title(t); ax.set_xlabel('seconds'); ax.set_xlim(left=0); ax.grid(True, color=GRID, lw=0.8); ax.tick_params(length=0)
axs[0].set_ylabel('answers finished, %'); axs[0].legend(frameon=False, fontsize=9, loc='lower right'); fig.tight_layout(); save(fig, '07_latency')
# 8 quiz tab
rows = []
for lab, f in (('model answered', [r for r in JL('baseline', 'quiz_tab_real.jsonl') if r['generated_by'] == 'ai']), ('built-in generator', [r for r in JL('baseline', 'quiz_tab_fallback.jsonl') if r['rep'] == 1])):
    q = sum(r['n_mcq'] for r in f); rows.append((lab, q, sum(r['mcq_with_cut_option'] for r in f), sum(r['template_stems'] for r in f)))
fig, ax = plt.subplots(figsize=(7.4, 2.5))
for i, (lab, q, cut, tem) in enumerate(rows):
    for d, v, col, nm in ((-0.18, cut, BLUE, 'has an option cut off mid-sentence'), (0.18, tem, ORANGE, 'uses the fixed question template')): ax.barh(i + d, 100 * v / q, height=0.31, color=col, label=nm if i == 0 else None); ax.text(100 * v / q + 1, i + d, f'{v}/{q}', va='center', fontsize=9)
ax.set_yticks([0, 1], [r[0] for r in rows]); ax.invert_yaxis(); ax.set_xlim(0, 112); ax.set_xticks(range(0, 101, 20), [f'{x}%' for x in range(0, 101, 20)]); ax.xaxis.grid(True, color=GRID, lw=0.8); ax.set_axisbelow(True); ax.tick_params(length=0); ax.set_xlabel('multiple-choice questions'); ax.set_title('Quiz tab: quality of generated questions (before; not changed)'); ax.legend(frameon=False, fontsize=8.5, loc='upper center', bbox_to_anchor=(0.45, -0.24), ncol=2); save(fig, '08_quiz_tab')
