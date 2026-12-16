// Replaying the past: how strong each topic, and how ready an exam, was at a past moment.
// The dashboard uses this for "readiness over time" and "change over 3 days".
#pragma once

#include <vector>

#include "autopilot/scoring.hpp"

namespace autopilot {

struct TopicCards {
  std::vector<CardInput> cards;
};

// Mean recall of the topic's cards at `t`, using only answers given by then. NaN if it has no cards.
double topicStrengthAt(const TopicCards& topic, double t);

// Readiness (mean strength of topics that have cards) at each time in `times`. NaN where no topic has cards.
std::vector<double> readinessSeries(const std::vector<TopicCards>& topics, const std::vector<double>& times);

}  // namespace autopilot
