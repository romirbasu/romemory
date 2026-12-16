// Memory model: how likely the student is to remember a card at a given moment.
//
// An FSRS-5 style estimate (the open-source scheduler behind Anki's FSRS, default weights), replayed
// from a card's answer history. Recall after t days with stability S is
//   R = (1 + FACTOR * t / S) ^ DECAY,   so R = 90% exactly when t = S.
// Times are milliseconds since 1970 (like JavaScript's Date.now()), durations in days.
#pragma once

#include <optional>
#include <vector>

namespace autopilot {

// Answer grades, numbered like FSRS: 1 Again, 2 Hard, 3 Good, 4 Easy.
enum class Grade : int { Again = 1, Hard = 2, Good = 3, Easy = 4 };

struct MemoryState {
  double stability;   // days until recall falls to 90%
  double difficulty;  // 1 (easy) .. 10 (hard)
  double lastReview;  // ms
};

struct GradedAnswer {
  double date;  // ms
  Grade grade;
};

constexpr double kDayMs = 24.0 * 60 * 60 * 1000;

// Chance of recalling a card `elapsedDays` after its last review.
double retrievability(double elapsedDays, double stability);

// Days until recall falls to `target` (90% by default, which is exactly the stability).
double intervalFor(double stability, double target = 0.9);

// The memory state after answering `grade` at time `at`. No state means a first answer.
MemoryState nextState(const std::optional<MemoryState>& state, Grade grade, double at);

// Replay a card's answers (sorted here, oldest first). Empty optional if never answered.
std::optional<MemoryState> replay(std::vector<GradedAnswer> answers);

// Chance of recall at `at`. A card that was never answered counts as 0.
double recallAt(const std::optional<MemoryState>& state, double at);

// Recall at `until` if the student reviews whenever recall drops to `target`, answering Good,
// starting at `from`. A card never answered is learned at `from`.
double recallIfOnSchedule(const std::optional<MemoryState>& state, double from, double until, double target = 0.9);

}  // namespace autopilot
