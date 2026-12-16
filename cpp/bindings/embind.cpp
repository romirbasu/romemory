// The bridge between JavaScript and the C++ engine, compiled with Emscripten's embind.
// Each function takes plain JavaScript arrays and objects (emscripten::val), converts them to the
// C++ structs in include/autopilot/, calls the engine, and returns plain JavaScript objects.
// TypeScript side: src/lib/engine.ts.
#include <emscripten/bind.h>
#include <emscripten/val.h>

#include <cmath>
#include <limits>

#include "autopilot/plan.hpp"
#include "autopilot/replay.hpp"
#include "autopilot/scoring.hpp"

using emscripten::val;
using namespace autopilot;

namespace {

double numberOrNaN(const val& v) {
  return v.isNull() || v.isUndefined() ? std::numeric_limits<double>::quiet_NaN() : v.as<double>();
}
val nullIfNaN(double x) { return std::isnan(x) ? val::null() : val(x); }

// { history: [{ date, score }], timesWrongInRow } -> CardInput
CardInput cardFromJs(const val& c) {
  CardInput out;
  out.timesWrongInRow = c["timesWrongInRow"].as<int>();
  const val history = c["history"];
  const int n = history["length"].as<int>();
  out.history.reserve(n);
  for (int i = 0; i < n; i++) {
    const val r = history[i];
    out.history.push_back({r["date"].as<double>(), r["score"].as<double>()});
  }
  return out;
}

std::vector<CardInput> cardsFromJs(const val& cards) {
  std::vector<CardInput> out;
  const int n = cards["length"].as<int>();
  out.reserve(n);
  for (int i = 0; i < n; i++) out.push_back(cardFromJs(cards[i]));
  return out;
}

val scoreCardsJs(const val& cards, double now) {
  val out = val::array();
  for (const CardInput& c : cardsFromJs(cards)) {
    const CardScore s = scoreCard(c, now);
    val o = val::object();
    o.set("status", static_cast<int>(s.status));
    o.set("reviews", s.reviews);
    o.set("lapses", s.lapses);
    o.set("last", s.last);
    o.set("recall", s.recall);
    o.set("stability", s.stability < 0 ? val::null() : val(s.stability));
    o.set("problem", s.problem);
    out.call<void>("push", o);
  }
  return out;
}

val projectCardsJs(const val& cards, double now, double examMs) {
  val out = val::array();
  for (const CardInput& c : cardsFromJs(cards)) {
    const Projection p = projectCard(c, now, examMs);
    val o = val::object();
    o.set("ifStop", p.ifStop);
    o.set("onPlan", p.onPlan);
    out.call<void>("push", o);
  }
  return out;
}

// topics: CardIn[][] ; times: number[]  ->  (number | null)[]
val readinessSeriesJs(const val& topics, const val& times) {
  std::vector<TopicCards> ts;
  const int n = topics["length"].as<int>();
  for (int i = 0; i < n; i++) ts.push_back({cardsFromJs(topics[i])});
  std::vector<double> at;
  const int m = times["length"].as<int>();
  for (int i = 0; i < m; i++) at.push_back(times[i].as<double>());
  val out = val::array();
  for (double x : readinessSeries(ts, at)) out.call<void>("push", nullIfNaN(x));
  return out;
}

// topics: [{ strength: number | null, cards: [{ isNew, nextDue: number | null }] }]
val planTodayJs(const val& topics, int daysLeft, double endOfToday) {
  std::vector<PlanTopicIn> in;
  const int n = topics["length"].as<int>();
  for (int i = 0; i < n; i++) {
    const val t = topics[i];
    PlanTopicIn topic{numberOrNaN(t["strength"]), {}};
    const val cards = t["cards"];
    const int m = cards["length"].as<int>();
    for (int k = 0; k < m; k++) topic.cards.push_back({cards[k]["isNew"].as<bool>(), numberOrNaN(cards[k]["nextDue"])});
    in.push_back(std::move(topic));
  }
  const PlanOut p = planToday(in, daysLeft, endOfToday);
  val out = val::object();
  out.set("due", p.due);
  out.set("fresh", p.fresh);
  out.set("total", p.total);
  out.set("minutes", p.minutes);
  out.set("newLeft", p.newLeft);
  val list = val::array();
  for (const PlanTopicOut& t : p.topics) {
    val o = val::object();
    o.set("index", t.index);
    o.set("due", t.due);
    o.set("fresh", t.fresh);
    list.call<void>("push", o);
  }
  out.set("topics", list);
  return out;
}

}  // namespace

EMSCRIPTEN_BINDINGS(autopilot_engine) {
  emscripten::function("scoreCards", &scoreCardsJs);
  emscripten::function("projectCards", &projectCardsJs);
  emscripten::function("readinessSeries", &readinessSeriesJs);
  emscripten::function("planToday", &planTodayJs);
}
