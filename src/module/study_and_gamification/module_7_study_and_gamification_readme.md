# Module 7: Study, Subject Checker & Gamification Engine (`./study_and_gamification/`) — Engine Reference & Integration Guide

## 1. Engine Overview & Supported Capabilities

`study_and_gamification` powers **Spaced-Repetition Flashcards (SRS)**, **Practice & Diagnostic Quizzes wrapped with a Deterministic Subject Checker** (Math, Symbolic Algebra, and Physics SI Units), **Motivational Study Minigames**, and the **Live Pomodoro Focus Timer**. All 4 files live inside `./study_and_gamification/` in pure **Node.js ES Modules (`.js`)**.

### Folder Layout
```text
project-root/
├── package.json
├── run_mock_tests.js
├── agent_orchestrator/
│   └── ... (Module 4 files)
├── tool_registry/
│   └── ... (Module 5 files)
├── knowledge_graph/
│   └── ... (Module 6 files)
└── study_and_gamification/
    ├── flashcard_srs.js
    ├── quiz_and_diagnostic.js
    ├── minigame_engine.js
    ├── pomodoro_controller.js
    └── MODULE_7_STUDY_AND_GAMIFICATION_README.md
```

### Core Capabilities Supported
- **Spaced-Repetition Flashcards (`flashcard_srs.js`)**: Assigns initial review intervals (`easy` = 72h, `medium` = 24h, `hard` = 4h), recalculates `next_review_at` and ease factors using an SM-2 algorithm on review, and filters due cards (`getDueFlashcards`).
- **Deterministic Subject Checker Wrapper (`quiz_and_diagnostic.js`)**:
  - **Pre-Publish AI Question Guard (`verifyQuizQuestionsWithSubjectChecker`)**: Evaluates `verification_expression` or `expected_value` on AI-generated quiz questions and auto-corrects `answer_index` if the AI pointed to the wrong multiple-choice option.
  - **Smart Student Answer Grader (`checkSubjectAnswerEquivalence`)**: Accepts equivalent student answers across **Physics SI Units** (`0.5 kN === 500 N`, `36 km/h === 10 m/s`), **Single-Variable Algebraic Expressions** (`2x + 4 === 2(x + 2)`), and **Numeric Rounding Tolerances** (`±1%`).
- **Adaptive Study Plan & Roadmap Sync (`gradeQuizAndAdjustStudyPlan`)**: Detects `weak_topics` (`< 60%`) and `thriving_topics` (`>= 85%`), recommends deeper visual explanations for weak areas, and triggers Module 6 (`knowledge_graph`) to re-rank the student's study roadmap automatically.
- **Motivational Study Minigames (`minigame_engine.js`)**: Runs `speed_match`, `boss_quiz` (with Boss HP depletion), and `streak_challenge` with combo multipliers (`x1.0` to `x3.0`) and XP/level progression.
- **Live Pomodoro Focus Controller (`pomodoro_controller.js`)**: Manages `active`, `completed`, and `abandoned` focus sessions, enforces `403 Forbidden` user ownership on `PATCH /api/v1/focus/:timer_id`, and emits `start_pomodoro` / `stop_pomodoro` SSE `client_command` events.

## 2. Sub-Module File Map (`./study_and_gamification/`)

| File Path | Sub-Module Role | Key Exports |
| :--- | :--- | :--- |
| `./study_and_gamification/flashcard_srs.js` | SM-2 Spaced Repetition & Deck Scheduler | `CARD_DIFFICULTIES`, `INITIAL_INTERVAL_HOURS`, `calculateNextFlashcardReview`, `prepareFlashcardDeck`, `getDueFlashcards` |
| `./study_and_gamification/quiz_and_diagnostic.js` | Subject Checker Wrapper & Diagnostic Plan Adjuster | `SI_UNIT_CONVERSIONS`, `parseNumberAndUnit`, `evaluateSafeMathExpression`, `checkSubjectAnswerEquivalence`, `verifyQuizQuestionsWithSubjectChecker`, `gradeQuizAndAdjustStudyPlan` |
| `./study_and_gamification/minigame_engine.js` | Minigame State Machine, Combo Streaks & XP | `MINIGAME_TYPES`, `BASE_XP_PER_CORRECT`, `XP_PER_LEVEL`, `createMinigameSession`, `scoreMinigameTurn` |
| `./study_and_gamification/pomodoro_controller.js` | Pomodoro Lifecycle & Unified Module 7 Factory | `FOCUS_STATUSES`, `createPomodoroController`, `createStudyAndGamificationEngine` |

## 3. Function Reference (Signatures, Parameters & Behavior)

### 3.1 `./study_and_gamification/flashcard_srs.js`
- **`calculateNextFlashcardReview(card, rating = 'good', now = new Date())`**: Computes `{ difficulty, interval_days, ease_factor, repetitions, next_review_at }` for ratings `'again' | 'hard' | 'good' | 'easy'`.
- **`prepareFlashcardDeck({ userId, courseTag, topic, cards, now })`**: Populates initial `next_review_at` timestamps and user/course ownership on AI-generated flashcards.
- **`getDueFlashcards(cards, referenceDate = new Date())`**: Returns due cards ordered by `hard` priority and earliest `next_review_at`.

### 3.2 `./study_and_gamification/quiz_and_diagnostic.js`
- **`parseNumberAndUnit(rawInput)`**: Parses strings like `"0.5 kN"` or `"36 km/h"` into `{ value, unit, baseValue, dimension }`.
- **`evaluateSafeMathExpression(expr, xValue = 1)`**: Safely evaluates math/algebra expressions (`2x + 4`, `sqrt(16) + 2^3`, `sin(pi/2)`) without unsafe `eval`.
- **`checkSubjectAnswerEquivalence(studentAnswer, expectedAnswer, options)`**: Returns `{ isCorrect, matchType, details }` where `matchType` is `'exact' | 'si_unit_equivalent' | 'numeric_tolerance' | 'algebraic_equivalent' | 'unit_mismatch' | 'mismatch'`.
- **`verifyQuizQuestionsWithSubjectChecker(questions)`**: Checks and auto-fixes `answer_index` on AI-generated STEM questions before saving.
- **`gradeQuizAndAdjustStudyPlan({ quiz, submissions })`**: Returns `{ overall_score, mastery_by_topic_id, weak_topics, thriving_topics, adaptive_study_plan_actions, graded_items }`.

### 3.3 `./study_and_gamification/minigame_engine.js`
- **`createMinigameSession({ userId, courseTag, topic, gameType, prompts })`**: Returns initial minigame state and `ui_widget: { widget_type: 'minigame_card', ... }`.
- **`scoreMinigameTurn(gameState, { challenge_id, submitted_answer, expected_answer, elapsed_ms })`**: Grades the turn using `checkSubjectAnswerEquivalence`, updates `current_streak`, `streak_multiplier`, `xp_earned`, and `boss_hp`.

### 3.4 `./study_and_gamification/pomodoro_controller.js`
- **`createPomodoroController(storagePort = null)`**: Returns `{ manageFocusSession, updateFocusSessionStatus, getTimer }`.
- **`createStudyAndGamificationEngine({ storagePort = null, knowledgeGraphEngine = null })`**: Returns the complete Module 7 engine ready to pass into Module 5's `createToolRegistry()`.

## 4. Department Plug-In Contracts

| Department / Module | Object Key | Methods Used / Consumed |
| :--- | :--- | :--- |
| **Database Team (PostgreSQL)** | `storagePort` *(optional; runs in-memory if `null`)* | `saveFlashcards()`, `saveQuiz()`, `upsertFocusSession()` |
| **Backend Module 5 (`./tool_registry/`)** | `studyGamificationEngine` passed into `createToolRegistry()` | Automatically delegates `create_flashcards`, `manage_focus_session`, and `start_study_minigame` to Module 7 |
| **Backend Module 6 (`./knowledge_graph/`)** | `knowledgeGraphEngine` passed into `createStudyAndGamificationEngine()` | `gradeDiagnosticAndSyncRoadmap()` automatically calls `knowledgeGraphEngine.buildStudyRoadmap()` with updated quiz mastery scores |
| **Frontend Team (REST + SSE)** | `ui_widget` (`flashcard_deck`, `practice_quiz`, `minigame_card`) & `client_command` (`start_pomodoro`, `stop_pomodoro`) | Renders interactive cards in chat and starts/stops the Top-Bar Pomodoro timer |

## 5. Quick-Start Wiring Example (All 4 Modules Working Together)

```javascript
import { createKnowledgeGraphEngine } from './knowledge_graph/auto_linker.js';
import { createStudyAndGamificationEngine } from './study_and_gamification/pomodoro_controller.js';
import { createToolRegistry } from './tool_registry/core_tool_handlers.js';
import { runAgentChatTurn } from './agent_orchestrator/agent_runner_loop.js';

const knowledgeGraphEngine = createKnowledgeGraphEngine({ storagePort: dbAdapter });
const studyGamificationEngine = createStudyAndGamificationEngine({
  storagePort: dbAdapter,
  knowledgeGraphEngine,
});

const toolRegistry = createToolRegistry({
  storagePort: dbAdapter,
  aiClientPort: aiAdapter,
  knowledgeGraphEngine,
  studyGamificationEngine,
});
```
