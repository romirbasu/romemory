// Today's plan: reviews due today plus enough new cards that every card is seen before the exam,
// weakest topics first.
#pragma once

#include <vector>

namespace autopilot {

struct PlanCard {
  bool isNew;
  double nextDue;  // ms; NaN if RemNote hasn't scheduled it
};

struct PlanTopicIn {
  double strength;  // 0..1; NaN if the topic has no cards
  std::vector<PlanCard> cards;
};

struct PlanTopicOut {
  int index;  // position in the input
  int due;
  int fresh;
};

struct PlanOut {
  int due = 0;
  int fresh = 0;
  int total = 0;
  int minutes = 0;
  int newLeft = 0;
  std::vector<PlanTopicOut> topics;  // weakest first, only topics with something to do
};

constexpr int kSecondsPerCard = 10;
constexpr int kNewPerDayNoDate = 15;

// `topics` must already be in title order (ties keep that order). `daysLeft` < 0 means no exam date.
PlanOut planToday(const std::vector<PlanTopicIn>& topics, int daysLeft, double endOfToday);

}  // namespace autopilot
