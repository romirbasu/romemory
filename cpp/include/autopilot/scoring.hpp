// Card scoring: statuses (new, weak, shaky, solid), recall, and exam-day projections for one card.
#pragma once

#include <optional>
#include <vector>

#include "autopilot/memory.hpp"

namespace autopilot {

// One entry of RemNote's repetition history. Scores: Again 0, Hard 0.5, Good 1, Easy 1.5;
// anything else (too early, reset, manual) is not an answer and is ignored.
struct Review {
  double date;  // ms
  double score;
};

struct CardInput {
  std::vector<Review> history;
  int timesWrongInRow = 0;
};

enum class Answer : int { Again = 0, Hard = 1, Good = 2, Easy = 3 };
enum class Status : int { New = 0, Weak = 1, Shaky = 2, Solid = 3 };

struct CardScore {
  Status status = Status::New;
  int reviews = 0;
  int lapses = 0;           // answers that were Again
  int last = -1;            // last Answer as an int, -1 if never answered
  double recall = 0;        // 0..1, estimated chance of remembering it now
  double stability = -1;    // days; -1 if never answered
  bool problem = false;     // keeps failing: worth rewriting
};

struct Projection {
  double ifStop;  // recall on exam day with no more reviews
  double onPlan;  // recall on exam day if reviewed on schedule
};

constexpr int kProblemLapses = 4;
constexpr int kProblemWrongInRow = 3;

std::optional<Answer> toAnswer(double score);

// The card's real answers up to `now`, oldest first.
std::vector<GradedAnswer> answersUpTo(const CardInput& card, double now);

CardScore scoreCard(const CardInput& card, double now);

Projection projectCard(const CardInput& card, double now, double examMs);

}  // namespace autopilot
