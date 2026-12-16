#include "autopilot/memory.hpp"

#include <algorithm>
#include <array>
#include <cmath>

namespace autopilot {
namespace {

// FSRS-5 default weights. `constexpr` means the compiler knows these at compile time.
constexpr std::array<double, 19> W = {0.40255, 1.18385, 3.173,  15.69105, 7.1949,  0.5345, 1.4604,
                                      0.0046,  1.54575, 0.1192, 1.01925,  1.9395,  0.11,   0.29605,
                                      2.2698,  0.2315,  2.9898, 0.51655,  0.6621};
constexpr double kDecay = -0.5;
constexpr double kFactor = 19.0 / 81.0;
constexpr double kMinS = 0.01;
constexpr double kMaxS = 36500;

double clampD(double d) { return std::clamp(d, 1.0, 10.0); }
double clampS(double s) { return std::clamp(s, kMinS, kMaxS); }
double g(Grade grade) { return static_cast<double>(static_cast<int>(grade)); }
double initDifficulty(Grade grade) { return clampD(W[4] - std::exp(W[5] * (g(grade) - 1)) + 1); }

}  // namespace

double retrievability(double elapsedDays, double stability) {
  return std::pow(1 + kFactor * std::max(0.0, elapsedDays) / stability, kDecay);
}

double intervalFor(double stability, double target) {
  return stability / kFactor * (std::pow(target, 1 / kDecay) - 1);
}

MemoryState nextState(const std::optional<MemoryState>& state, Grade grade, double at) {
  if (!state) return {clampS(W[static_cast<int>(grade) - 1]), initDifficulty(grade), at};

  const double elapsed = (at - state->lastReview) / kDayMs;
  const double S = state->stability;
  const double D = state->difficulty;

  // Difficulty moves with the grade, damped near 10, and is pulled back toward the "Easy" default.
  const double dPrime = D - W[6] * (g(grade) - 3) * ((10 - D) / 9);
  const double difficulty = clampD(W[7] * initDifficulty(Grade::Easy) + (1 - W[7]) * dPrime);

  double stability;
  if (elapsed < 1) {
    // Same-day review (FSRS-5 short-term formula).
    stability = S * std::exp(W[17] * (g(grade) - 3 + W[18]));
  } else {
    const double R = retrievability(elapsed, S);
    if (grade == Grade::Again) {
      const double forgot = W[11] * std::pow(D, -W[12]) * (std::pow(S + 1, W[13]) - 1) * std::exp(W[14] * (1 - R));
      stability = std::min(forgot, S);
    } else {
      const double hard = grade == Grade::Hard ? W[15] : 1;
      const double easy = grade == Grade::Easy ? W[16] : 1;
      stability = S * (1 + std::exp(W[8]) * (11 - D) * std::pow(S, -W[9]) * (std::exp(W[10] * (1 - R)) - 1) * hard * easy);
    }
  }
  return {clampS(stability), difficulty, at};
}

std::optional<MemoryState> replay(std::vector<GradedAnswer> answers) {
  // stable_sort keeps answers with equal dates in their original order, like JavaScript's sort.
  std::stable_sort(answers.begin(), answers.end(), [](const GradedAnswer& a, const GradedAnswer& b) { return a.date < b.date; });
  std::optional<MemoryState> s;
  for (const auto& a : answers) s = nextState(s, a.grade, a.date);
  return s;
}

double recallAt(const std::optional<MemoryState>& state, double at) {
  return state ? retrievability((at - state->lastReview) / kDayMs, state->stability) : 0.0;
}

double recallIfOnSchedule(const std::optional<MemoryState>& state, double from, double until, double target) {
  if (until <= from) return recallAt(state, until);
  MemoryState s = state ? *state : nextState(std::nullopt, Grade::Good, from);
  for (int i = 0; i < 200; i++) {
    double due = s.lastReview + intervalFor(s.stability, target) * kDayMs;
    if (due < from) due = from;
    if (due > until) break;
    s = nextState(s, Grade::Good, due);
  }
  return recallAt(s, until);
}

}  // namespace autopilot
