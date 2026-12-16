#include "autopilot/scoring.hpp"

#include <algorithm>

namespace autopilot {

std::optional<Answer> toAnswer(double score) {
  if (score == 0) return Answer::Again;
  if (score == 0.5) return Answer::Hard;
  if (score == 1) return Answer::Good;
  if (score == 1.5) return Answer::Easy;
  return std::nullopt;  // too early, leech, reset, manual date or ease: not an answer
}

std::vector<GradedAnswer> answersUpTo(const CardInput& card, double now) {
  std::vector<GradedAnswer> out;
  for (const Review& r : card.history) {
    const auto a = toAnswer(r.score);
    if (a && r.date <= now) out.push_back({r.date, static_cast<Grade>(static_cast<int>(*a) + 1)});
  }
  std::stable_sort(out.begin(), out.end(), [](const GradedAnswer& x, const GradedAnswer& y) { return x.date < y.date; });
  return out;
}

CardScore scoreCard(const CardInput& card, double now) {
  const std::vector<GradedAnswer> answers = answersUpTo(card, now);
  CardScore s;
  s.reviews = static_cast<int>(answers.size());
  s.lapses = static_cast<int>(std::count_if(answers.begin(), answers.end(), [](const GradedAnswer& a) { return a.grade == Grade::Again; }));

  if (answers.empty()) {
    s.status = Status::New;
  } else {
    const Grade last = answers.back().grade;
    s.last = static_cast<int>(last) - 1;
    bool againInLast3 = false;
    for (size_t i = answers.size() >= 3 ? answers.size() - 3 : 0; i < answers.size(); i++) againInLast3 |= answers[i].grade == Grade::Again;

    if (last == Grade::Again || card.timesWrongInRow > 0) s.status = Status::Weak;
    else if (last == Grade::Hard) s.status = Status::Shaky;
    else if (s.lapses >= 2 && againInLast3) s.status = Status::Shaky;  // right now, but missed recently and often
    else s.status = Status::Solid;
  }

  const auto memory = replay(answers);
  s.recall = recallAt(memory, now);
  s.stability = memory ? memory->stability : -1;
  s.problem = s.lapses >= kProblemLapses || card.timesWrongInRow >= kProblemWrongInRow;
  return s;
}

Projection projectCard(const CardInput& card, double now, double examMs) {
  const auto memory = replay(answersUpTo(card, now));
  return {recallAt(memory, examMs), recallIfOnSchedule(memory, now, examMs)};
}

}  // namespace autopilot
