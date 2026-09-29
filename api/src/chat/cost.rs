//! Money, in units of 1e-8 USD: tokens times a price in US cents per million tokens.

use crate::config::ChatConfig;

use super::anthropic::Usage;

/// Anthropic's multipliers on the input price: 5-minute cache writes 1.25x, cache reads 0.1x.
const CACHE_WRITE_PERCENT: i64 = 125;
const CACHE_READ_PERCENT: i64 = 10;

fn percent_up(units: i64, percent: i64) -> i64 {
    (units.saturating_mul(percent) + 99) / 100
}

/// What a finished call cost.
pub fn cost_units(cfg: &ChatConfig, u: Usage) -> i64 {
    let input = cfg.price_input_cents_per_mtok;
    u.input
        .saturating_mul(input)
        .saturating_add(percent_up(
            u.cache_write.saturating_mul(input),
            CACHE_WRITE_PERCENT,
        ))
        .saturating_add(percent_up(
            u.cache_read.saturating_mul(input),
            CACHE_READ_PERCENT,
        ))
        .saturating_add(u.output.saturating_mul(cfg.price_output_cents_per_mtok))
}

/// Upper bound reserved before a call: every input token priced as a cache write (the dearest case), an
/// estimate of one token per three characters (English averages about four), and a full-length reply.
pub fn worst_case_units(cfg: &ChatConfig, input_chars: usize) -> i64 {
    let tokens = i64::try_from(input_chars / 3)
        .unwrap_or(i64::MAX)
        .saturating_add(500);
    percent_up(
        tokens.saturating_mul(cfg.price_input_cents_per_mtok),
        CACHE_WRITE_PERCENT,
    )
    .saturating_add(
        i64::from(cfg.max_output_tokens).saturating_mul(cfg.price_output_cents_per_mtok),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sonnet_5_prices() {
        let cfg = ChatConfig::disabled(); // $2 / $10 per million tokens
        // 1M input tokens cost $2 = 2e8 units.
        let u = Usage {
            input: 1_000_000,
            ..Usage::default()
        };
        assert_eq!(cost_units(&cfg, u), 200_000_000);
        let u = Usage {
            output: 1_000_000,
            ..Usage::default()
        };
        assert_eq!(cost_units(&cfg, u), 1_000_000_000);
        let u = Usage {
            cache_read: 1_000_000,
            ..Usage::default()
        };
        assert_eq!(cost_units(&cfg, u), 20_000_000);
        let u = Usage {
            cache_write: 1_000_000,
            ..Usage::default()
        };
        assert_eq!(cost_units(&cfg, u), 250_000_000);
    }

    #[test]
    fn reservation_covers_a_full_uncached_call() {
        let cfg = ChatConfig::disabled();
        let chars = 90_000;
        let actual = Usage {
            cache_write: 90_000 / 4,
            output: i64::from(cfg.max_output_tokens),
            ..Usage::default()
        };
        assert!(worst_case_units(&cfg, chars) >= cost_units(&cfg, actual));
    }
}
