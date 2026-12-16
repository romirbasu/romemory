#include "autopilot/plan.hpp"

#include <algorithm>
#include <cmath>
#include <numeric>

namespace autopilot {

PlanOut planToday(const std::vector<PlanTopicIn>& topics, int daysLeft, double endOfToday) {
  // Order topic indices weakest first; stable_sort keeps the given title order for ties.
  std::vector<int> order(topics.size());
  std::iota(order.begin(), order.end(), 0);
  auto strength = [&](int i) { return std::isnan(topics[i].strength) ? 0.0 : topics[i].strength; };
  std::stable_sort(order.begin(), order.end(), [&](int a, int b) { return strength(a) < strength(b); });

  int totalNew = 0;
  for (const auto& t : topics)
    for (const auto& c : t.cards) totalNew += c.isNew ? 1 : 0;

  // Exam today or tomorrow: everything left. No date: a steady default.
  const int quota = daysLeft < 0 ? std::min(totalNew, kNewPerDayNoDate)
                                 : static_cast<int>(std::ceil(static_cast<double>(totalNew) / std::max(1, daysLeft)));

  PlanOut out;
  int quotaLeft = quota;
  for (int i : order) {
    int due = 0, fresh = 0;
    for (const auto& c : topics[i].cards) {
      if (c.isNew) fresh++;
      else if (!std::isnan(c.nextDue) && c.nextDue <= endOfToday) due++;
    }
    fresh = std::min(quotaLeft, fresh);
    quotaLeft -= fresh;
    if (due || fresh) out.topics.push_back({i, due, fresh});
    out.due += due;
  }
  out.fresh = quota - quotaLeft;
  out.total = out.due + out.fresh;
  out.minutes = static_cast<int>(std::ceil(out.total * kSecondsPerCard / 60.0));
  out.newLeft = totalNew - out.fresh;
  return out;
}

}  // namespace autopilot
