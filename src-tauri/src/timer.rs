//! Pure pomodoro state machine. Time is passed in as milliseconds from a
//! monotonic clock, so the logic has no hidden clock and is easy to test.

use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Phase {
    Focus,
    ShortBreak,
    LongBreak,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Config {
    pub focus_ms: u64,
    pub short_ms: u64,
    pub long_ms: u64,
    /// A long break follows every `long_every` completed focus sessions.
    pub long_every: u32,
    pub auto_start_breaks: bool,
    pub auto_start_focus: bool,
}

impl Default for Config {
    fn default() -> Self {
        Self {
            focus_ms: 25 * 60_000,
            short_ms: 5 * 60_000,
            long_ms: 15 * 60_000,
            long_every: 4,
            auto_start_breaks: true,
            auto_start_focus: false,
        }
    }
}

impl Config {
    /// Clamp values a caller may send to a sane range.
    pub fn sanitized(mut self) -> Self {
        let clamp = |v: u64| v.clamp(60_000, 180 * 60_000);
        self.focus_ms = clamp(self.focus_ms);
        self.short_ms = clamp(self.short_ms);
        self.long_ms = clamp(self.long_ms);
        self.long_every = self.long_every.clamp(1, 12);
        self
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    pub phase: Phase,
    pub running: bool,
    pub remaining_ms: u64,
    pub duration_ms: u64,
    /// Focus sessions completed in the current set (0..long_every).
    pub cycle_pos: u32,
    pub long_every: u32,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Completed {
    pub phase: Phase,
    pub duration_ms: u64,
    pub next: Phase,
}

#[derive(Debug)]
pub struct Timer {
    cfg: Config,
    phase: Phase,
    running: bool,
    /// Deadline while running.
    ends_at: u64,
    /// Remaining time while paused.
    remaining: u64,
    /// Completed focus sessions since the last long break.
    focus_done: u32,
}

impl Timer {
    pub fn new(cfg: Config) -> Self {
        let cfg = cfg.sanitized();
        let remaining = cfg.focus_ms;
        Self { cfg, phase: Phase::Focus, running: false, ends_at: 0, remaining, focus_done: 0 }
    }

    fn duration(&self, phase: Phase) -> u64 {
        match phase {
            Phase::Focus => self.cfg.focus_ms,
            Phase::ShortBreak => self.cfg.short_ms,
            Phase::LongBreak => self.cfg.long_ms,
        }
    }

    #[cfg(test)]
    pub fn running(&self) -> bool {
        self.running
    }

    pub fn remaining(&self, now: u64) -> u64 {
        if self.running {
            self.ends_at.saturating_sub(now)
        } else {
            self.remaining
        }
    }

    pub fn start(&mut self, now: u64) {
        if !self.running {
            self.running = true;
            self.ends_at = now + self.remaining;
        }
    }

    pub fn pause(&mut self, now: u64) {
        if self.running {
            self.remaining = self.remaining(now);
            self.running = false;
        }
    }

    pub fn toggle(&mut self, now: u64) {
        if self.running {
            self.pause(now)
        } else {
            self.start(now)
        }
    }

    /// Stop and restore the full length of the current phase.
    pub fn reset(&mut self) {
        self.running = false;
        self.remaining = self.duration(self.phase);
    }

    /// Jump to the next phase without counting the current one as done.
    pub fn skip(&mut self, now: u64) {
        self.advance(now, false);
    }

    /// Switch to a phase chosen by the user, stopped and at full length.
    pub fn set_phase(&mut self, phase: Phase) {
        self.phase = phase;
        self.reset();
    }

    pub fn set_config(&mut self, cfg: Config) {
        let cfg = cfg.sanitized();
        let untouched = !self.running && self.remaining == self.duration(self.phase);
        self.cfg = cfg;
        if untouched {
            self.remaining = self.duration(self.phase);
        }
        self.focus_done = self.focus_done.min(self.cfg.long_every.saturating_sub(1));
    }

    /// Call often. Returns the finished phase when the deadline has passed.
    pub fn tick(&mut self, now: u64) -> Option<Completed> {
        if self.running && now >= self.ends_at {
            Some(self.advance(now, true))
        } else {
            None
        }
    }

    fn advance(&mut self, now: u64, completed: bool) -> Completed {
        let was = self.phase;
        let next = match was {
            Phase::Focus => {
                if completed {
                    self.focus_done += 1;
                }
                if completed && self.focus_done >= self.cfg.long_every {
                    Phase::LongBreak
                } else {
                    Phase::ShortBreak
                }
            }
            Phase::LongBreak => {
                self.focus_done = 0;
                Phase::Focus
            }
            Phase::ShortBreak => Phase::Focus,
        };
        let duration_ms = self.duration(was);
        self.phase = next;
        self.remaining = self.duration(next);
        let auto = match next {
            Phase::Focus => self.cfg.auto_start_focus,
            _ => self.cfg.auto_start_breaks,
        };
        self.running = false;
        if completed && auto {
            self.start(now);
        }
        Completed { phase: was, duration_ms, next }
    }

    pub fn snapshot(&self, now: u64) -> Snapshot {
        Snapshot {
            phase: self.phase,
            running: self.running,
            remaining_ms: self.remaining(now),
            duration_ms: self.duration(self.phase),
            cycle_pos: self.focus_done,
            long_every: self.cfg.long_every,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const MIN: u64 = 60_000;

    fn cfg() -> Config {
        Config {
            focus_ms: 25 * MIN,
            short_ms: 5 * MIN,
            long_ms: 15 * MIN,
            long_every: 2,
            auto_start_breaks: true,
            auto_start_focus: false,
        }
    }

    #[test]
    fn starts_stopped_at_full_focus() {
        let t = Timer::new(cfg());
        let s = t.snapshot(0);
        assert_eq!(s.phase, Phase::Focus);
        assert!(!s.running);
        assert_eq!(s.remaining_ms, 25 * MIN);
    }

    #[test]
    fn counts_down_pauses_and_resumes() {
        let mut t = Timer::new(cfg());
        t.start(1_000);
        assert_eq!(t.remaining(1_000 + MIN), 24 * MIN);
        t.pause(1_000 + MIN);
        assert_eq!(t.remaining(1_000 + 10 * MIN), 24 * MIN);
        t.start(50 * MIN);
        assert_eq!(t.remaining(51 * MIN), 23 * MIN);
    }

    #[test]
    fn completes_focus_then_auto_starts_break() {
        let mut t = Timer::new(cfg());
        t.start(0);
        assert_eq!(t.tick(25 * MIN - 1), None);
        let done = t.tick(25 * MIN).unwrap();
        assert_eq!(done.phase, Phase::Focus);
        assert_eq!(done.next, Phase::ShortBreak);
        let s = t.snapshot(25 * MIN);
        assert!(s.running);
        assert_eq!(s.cycle_pos, 1);
        // Break ends, focus does not auto-start.
        let done = t.tick(30 * MIN).unwrap();
        assert_eq!(done.phase, Phase::ShortBreak);
        assert!(!t.running());
        assert_eq!(t.remaining(31 * MIN), 25 * MIN);
    }

    #[test]
    fn long_break_after_every_n_focus_sessions() {
        let mut t = Timer::new(cfg());
        let mut now = 0;
        for _ in 0..2 {
            t.start(now);
            now += 25 * MIN;
            t.tick(now).unwrap();
            if t.snapshot(now).phase == Phase::ShortBreak {
                now += 5 * MIN;
                t.tick(now).unwrap();
            }
        }
        let s = t.snapshot(now);
        assert_eq!(s.phase, Phase::LongBreak);
        assert_eq!(s.cycle_pos, 2);
        now += 15 * MIN;
        t.tick(now).unwrap();
        assert_eq!(t.snapshot(now).cycle_pos, 0);
        assert_eq!(t.snapshot(now).phase, Phase::Focus);
    }

    #[test]
    fn skip_does_not_count_and_stops() {
        let mut t = Timer::new(cfg());
        t.start(0);
        t.skip(MIN);
        let s = t.snapshot(MIN);
        assert_eq!(s.phase, Phase::ShortBreak);
        assert_eq!(s.cycle_pos, 0);
        assert!(!s.running);
    }

    #[test]
    fn config_change_applies_to_untouched_phase_only() {
        let mut t = Timer::new(cfg());
        t.set_config(Config { focus_ms: 50 * MIN, ..cfg() });
        assert_eq!(t.remaining(0), 50 * MIN);
        t.start(0);
        t.set_config(Config { focus_ms: 10 * MIN, ..cfg() });
        assert_eq!(t.remaining(MIN), 49 * MIN);
    }

    #[test]
    fn sanitizes_config() {
        let c = Config { focus_ms: 0, long_every: 0, ..cfg() }.sanitized();
        assert_eq!(c.focus_ms, MIN);
        assert_eq!(c.long_every, 1);
    }
}
