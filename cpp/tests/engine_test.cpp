// Native tests for the C++ engine. Build and run with: npm run test:cpp
// They check hand-written expectations, then every case in golden.txt, which the TypeScript engine
// wrote (src/lib/__tests__/golden.test.ts). So C++ and TypeScript must agree to 1e-9.
#include <cmath>
#include <fstream>
#include <iostream>
#include <limits>
#include <sstream>
#include <string>
#include <vector>

#include "autopilot/memory.hpp"
#include "autopilot/plan.hpp"
#include "autopilot/replay.hpp"
#include "autopilot/scoring.hpp"

using namespace autopilot;

static int failures = 0;
static int checks = 0;

static void check(bool ok, const std::string& what) {
  checks++;
  if (!ok) {
    failures++;
    if (failures <= 20) std::cerr << "FAIL: " << what << "\n";
  }
}
static bool near(double a, double b) { return std::fabs(a - b) <= 1e-9 * std::max(1.0, std::fabs(b)); }
static double orNaN(double x) { return x == -1 ? std::numeric_limits<double>::quiet_NaN() : x; }

static CardInput readCard(std::istringstream& in) {
  CardInput c;
  int n;
  in >> c.timesWrongInRow >> n;
  c.history.resize(n);
  for (auto& r : c.history) in >> r.date >> r.score;
  return c;
}

static void handWritten() {
  check(near(retrievability(10, 10), 0.9), "recall is 90% when t equals stability");
  check(near(intervalFor(10), 10), "interval at 90% equals stability");
  check(recallAt(std::nullopt, 0) == 0, "a never-reviewed card counts as 0");
  const double now = 1.8e12;
  const auto first = nextState(std::nullopt, Grade::Good, now - 10 * kDayMs);
  check(nextState(first, Grade::Good, now).stability > first.stability, "a good review grows stability");
  check(nextState(first, Grade::Again, now).stability < first.stability, "a lapse shrinks stability");
  check(recallIfOnSchedule(std::nullopt, now, now + 40 * kDayMs) > 0.85, "a new card is learned on the plan");

  CardInput weak{{{now - kDayMs, 0}}, 0};
  check(scoreCard(weak, now).status == Status::Weak, "last Again is weak");
  CardInput ignored{{{now - kDayMs, 0.01}, {now - kDayMs, 3}}, 0};
  check(scoreCard(ignored, now).reviews == 0, "non-answers are ignored");
}

static void golden(const std::string& path) {
  std::ifstream file(path);
  if (!file) {
    std::cerr << "Cannot open " << path << "\n";
    failures++;
    return;
  }
  std::string line;
  int lineNo = 0;
  while (std::getline(file, line)) {
    lineNo++;
    std::istringstream in(line);
    std::string kind, bar;
    in >> kind;
    const std::string where = "golden.txt line " + std::to_string(lineNo) + " (" + kind + ")";

    if (kind == "C") {
      double now, examMs;
      in >> now >> examMs;
      CardInput card = readCard(in);
      in >> bar;
      int status, reviews, lapses, last, problem;
      double recall, stability, ifStop, onPlan;
      in >> status >> reviews >> lapses >> last >> recall >> stability >> problem >> ifStop >> onPlan;
      const CardScore s = scoreCard(card, now);
      const Projection p = projectCard(card, now, examMs);
      check(static_cast<int>(s.status) == status, where + " status");
      check(s.reviews == reviews && s.lapses == lapses && s.last == last, where + " counts");
      check(near(s.recall, recall), where + " recall");
      check(near(s.stability, stability), where + " stability");
      check(s.problem == (problem == 1), where + " problem");
      check(near(p.ifStop, ifStop), where + " ifStop");
      check(near(p.onPlan, onPlan), where + " onPlan");
    } else if (kind == "P") {
      int daysLeft, nTopics;
      double end;
      in >> daysLeft >> end >> nTopics;
      std::vector<PlanTopicIn> topics(nTopics);
      for (auto& t : topics) {
        int n;
        in >> t.strength >> n;
        t.strength = orNaN(t.strength);
        t.cards.resize(n);
        for (auto& c : t.cards) {
          int isNew;
          in >> isNew >> c.nextDue;
          c.isNew = isNew == 1;
          c.nextDue = orNaN(c.nextDue);
        }
      }
      in >> bar;
      PlanOut want;
      int nOut;
      in >> want.due >> want.fresh >> want.total >> want.minutes >> want.newLeft >> nOut;
      want.topics.resize(nOut);
      for (auto& t : want.topics) in >> t.index >> t.due >> t.fresh;
      const PlanOut got = planToday(topics, daysLeft, end);
      bool same = got.due == want.due && got.fresh == want.fresh && got.total == want.total && got.minutes == want.minutes &&
                  got.newLeft == want.newLeft && got.topics.size() == want.topics.size();
      for (size_t i = 0; same && i < got.topics.size(); i++)
        same = got.topics[i].index == want.topics[i].index && got.topics[i].due == want.topics[i].due && got.topics[i].fresh == want.topics[i].fresh;
      check(same, where + " plan");
    } else if (kind == "S") {
      int nTopics;
      in >> nTopics;
      std::vector<TopicCards> topics(nTopics);
      for (auto& t : topics) {
        int n;
        in >> n;
        for (int k = 0; k < n; k++) t.cards.push_back(readCard(in));
      }
      int nTimes;
      in >> nTimes;
      std::vector<double> times(nTimes);
      for (auto& t : times) in >> t;
      in >> bar;
      const std::vector<double> got = readinessSeries(topics, times);
      for (int i = 0; i < nTimes; i++) {
        double want;
        in >> want;
        check(want == -1 ? std::isnan(got[i]) : near(got[i], want), where + " point " + std::to_string(i));
      }
    }
  }
}

int main(int argc, char** argv) {
  handWritten();
  golden(argc > 1 ? argv[1] : "cpp/tests/golden.txt");
  std::cout << checks - failures << "/" << checks << " checks passed\n";
  return failures ? 1 : 0;
}
