#include "autopilot/replay.hpp"

#include <cmath>
#include <limits>

namespace autopilot {

double topicStrengthAt(const TopicCards& topic, double t) {
  if (topic.cards.empty()) return std::numeric_limits<double>::quiet_NaN();
  double sum = 0;
  for (const CardInput& c : topic.cards) sum += recallAt(replay(answersUpTo(c, t)), t);
  return sum / static_cast<double>(topic.cards.size());
}

std::vector<double> readinessSeries(const std::vector<TopicCards>& topics, const std::vector<double>& times) {
  std::vector<double> out;
  out.reserve(times.size());
  for (double t : times) {
    double sum = 0;
    int n = 0;
    for (const TopicCards& topic : topics) {
      const double s = topicStrengthAt(topic, t);
      if (!std::isnan(s)) {
        sum += s;
        n++;
      }
    }
    out.push_back(n ? sum / n : std::numeric_limits<double>::quiet_NaN());
  }
  return out;
}

}  // namespace autopilot
