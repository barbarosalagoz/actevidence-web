//! Server-side validation of the review-request form. Mirrors `web/src/lib/form/schema.ts`
//! exactly; `shared/validation-cases.json` is run by both test suites to keep them in step.

use std::collections::BTreeMap;

use serde::Serialize;
use unicode_normalization::UnicodeNormalization;
use url::Url;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, utoipa::ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum ErrorCode {
    Required,
    TooShort,
    TooLong,
    InvalidEmail,
    InvalidUrl,
    InvalidChoice,
    ConsentRequired,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, sqlx::Type, utoipa::ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum Topic {
    Review,
    Workshop,
    Other,
}

impl Topic {
    pub fn as_str(self) -> &'static str {
        match self {
            Topic::Review => "review",
            Topic::Workshop => "workshop",
            Topic::Other => "other",
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ReviewRequest {
    pub topic: Topic,
    pub name: String,
    pub email: String,
    pub company: String,
    pub website: String,
    pub system: String,
    pub touchpoint: String,
    pub markets: String,
    pub message: String,
}

pub type Errors = BTreeMap<&'static str, ErrorCode>;

struct Rule {
    field: &'static str,
    min: usize,
    max: usize,
    multiline: bool,
    review_only: bool,
}

const RULES: [Rule; 8] = [
    Rule {
        field: "name",
        min: 2,
        max: 120,
        multiline: false,
        review_only: false,
    },
    Rule {
        field: "email",
        min: 0,
        max: 254,
        multiline: false,
        review_only: false,
    },
    Rule {
        field: "company",
        min: 1,
        max: 160,
        multiline: false,
        review_only: false,
    },
    Rule {
        field: "website",
        min: 0,
        max: 300,
        multiline: false,
        review_only: true,
    },
    Rule {
        field: "system",
        min: 0,
        max: 200,
        multiline: false,
        review_only: true,
    },
    Rule {
        field: "touchpoint",
        min: 0,
        max: 500,
        multiline: true,
        review_only: true,
    },
    Rule {
        field: "markets",
        min: 0,
        max: 200,
        multiline: false,
        review_only: true,
    },
    Rule {
        field: "message",
        min: 10,
        max: 2000,
        multiline: true,
        review_only: false,
    },
];

/// Control characters (except tab/newline), zero-width and bidi-override characters.
fn is_unsafe(c: char) -> bool {
    matches!(c,
        '\u{0000}'..='\u{0008}' | '\u{000B}' | '\u{000C}' | '\u{000E}'..='\u{001F}' | '\u{007F}'
        | '\u{200B}'..='\u{200F}' | '\u{202A}'..='\u{202E}' | '\u{2066}'..='\u{2069}' | '\u{FEFF}')
}

/// NFC-normalises, strips unsafe characters, trims, and collapses whitespace like the web client.
pub fn clean_text(value: Option<&serde_json::Value>, multiline: bool) -> String {
    let Some(serde_json::Value::String(s)) = value else {
        return String::new();
    };
    let text: String = s
        .nfc()
        .filter(|c| !is_unsafe(*c))
        .collect::<String>()
        .replace("\r\n", "\n")
        .replace('\r', "\n");
    if multiline {
        let mut out = String::with_capacity(text.len());
        let mut newlines = 0;
        let mut last_space = false;
        for c in text.chars() {
            match c {
                '\n' => {
                    newlines += 1;
                    last_space = false;
                    if newlines <= 2 {
                        out.push('\n');
                    }
                }
                ' ' | '\t' => {
                    newlines = 0;
                    if !last_space {
                        out.push(' ');
                    }
                    last_space = true;
                }
                _ => {
                    newlines = 0;
                    last_space = false;
                    out.push(c);
                }
            }
        }
        out.trim().to_owned()
    } else {
        text.split_whitespace().collect::<Vec<_>>().join(" ")
    }
}

/// Same rule as the web client: `^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]{2,}$`.
pub fn is_valid_email(email: &str) -> bool {
    let bad = |c: char| c.is_whitespace() || "@<>()[]\\,;:\"".contains(c);
    let Some((local, domain)) = email.split_once('@') else {
        return false;
    };
    if local.is_empty() || local.chars().any(bad) || domain.chars().any(bad) {
        return false;
    }
    // Like the regex: some dot must have at least one character before it and two after it.
    domain
        .char_indices()
        .any(|(i, c)| c == '.' && i > 0 && domain[i + 1..].chars().count() >= 2)
}

/// Accepts `example.com` or an http(s) URL; returns the normalised URL, or None.
pub fn normalise_url(value: &str) -> Option<String> {
    let has_scheme = value.find(':').is_some_and(|i| {
        let scheme = &value[..i];
        scheme
            .chars()
            .next()
            .is_some_and(|c| c.is_ascii_alphabetic())
            && scheme
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || "+.-".contains(c))
    });
    let candidate = if has_scheme {
        value.to_owned()
    } else {
        format!("https://{value}")
    };
    let url = Url::parse(&candidate).ok()?;
    if !matches!(url.scheme(), "http" | "https")
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return None;
    }
    if !url.host_str()?.contains('.') {
        return None;
    }
    Some(url.into())
}

pub fn validate_review_request(
    input: &serde_json::Map<String, serde_json::Value>,
) -> Result<ReviewRequest, Errors> {
    let mut errors = Errors::new();
    let topic_raw = clean_text(input.get("topic"), false);
    let topic = match topic_raw.as_str() {
        "review" => Some(Topic::Review),
        "workshop" => Some(Topic::Workshop),
        "other" => Some(Topic::Other),
        "" => {
            errors.insert("topic", ErrorCode::Required);
            None
        }
        _ => {
            errors.insert("topic", ErrorCode::InvalidChoice);
            None
        }
    };

    let mut values = BTreeMap::new();
    for rule in &RULES {
        let value = clean_text(input.get(rule.field), rule.multiline);
        let required = !rule.review_only || topic_raw == "review";
        let len = value.chars().count();
        if value.is_empty() {
            if required {
                errors.insert(rule.field, ErrorCode::Required);
            }
        } else if len > rule.max {
            errors.insert(rule.field, ErrorCode::TooLong);
        } else if rule.min > 0 && len < rule.min {
            errors.insert(rule.field, ErrorCode::TooShort);
        }
        values.insert(rule.field, value);
    }

    if !values["email"].is_empty()
        && !errors.contains_key("email")
        && !is_valid_email(&values["email"])
    {
        errors.insert("email", ErrorCode::InvalidEmail);
    }
    if !values["website"].is_empty() && !errors.contains_key("website") {
        match normalise_url(&values["website"]) {
            Some(url) if url.chars().count() <= 300 => {
                values.insert("website", url);
            }
            _ => {
                errors.insert("website", ErrorCode::InvalidUrl);
            }
        }
    }

    let consent = matches!(input.get("consent"), Some(serde_json::Value::Bool(true)))
        || matches!(input.get("consent"), Some(serde_json::Value::String(s)) if s == "on" || s == "true");
    if !consent {
        errors.insert("consent", ErrorCode::ConsentRequired);
    }

    match topic {
        Some(topic) if errors.is_empty() => {
            let mut take = |k: &str| values.remove(k).unwrap_or_default();
            Ok(ReviewRequest {
                topic,
                name: take("name"),
                email: take("email"),
                company: take("company"),
                website: take("website"),
                system: take("system"),
                touchpoint: take("touchpoint"),
                markets: take("markets"),
                message: take("message"),
            })
        }
        _ => Err(errors),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[derive(serde::Deserialize)]
    struct Case {
        name: String,
        input: serde_json::Map<String, serde_json::Value>,
        ok: Option<BTreeMap<String, String>>,
        errors: Option<BTreeMap<String, String>>,
    }

    /// The same cases run in web/tests/validation-parity.test.ts.
    #[test]
    fn shared_validation_cases() {
        let raw = include_str!("../../shared/validation-cases.json");
        let file: serde_json::Value = serde_json::from_str(raw).unwrap_or_default();
        let cases: Vec<Case> = serde_json::from_value(file["cases"].clone()).unwrap_or_default();
        assert!(cases.len() >= 15, "cases file not loaded");
        for case in cases {
            let result = validate_review_request(&case.input);
            match (result, case.ok, case.errors) {
                (Ok(data), Some(expected), None) => {
                    let got = serde_json::json!({
                        "topic": data.topic.as_str(), "name": data.name, "email": data.email,
                        "company": data.company, "website": data.website, "system": data.system,
                        "touchpoint": data.touchpoint, "markets": data.markets, "message": data.message,
                    });
                    for (k, v) in expected {
                        assert_eq!(
                            got[&k],
                            serde_json::Value::String(v),
                            "{}: field {k}",
                            case.name
                        );
                    }
                }
                (Err(errors), None, Some(expected)) => {
                    let got: BTreeMap<String, String> = errors
                        .into_iter()
                        .map(|(k, v)| {
                            (
                                k.to_owned(),
                                serde_json::to_value(v)
                                    .ok()
                                    .and_then(|v| v.as_str().map(str::to_owned))
                                    .unwrap_or_default(),
                            )
                        })
                        .collect();
                    assert_eq!(got, expected, "{}", case.name);
                }
                (result, ok, errors) => panic!(
                    "{}: got {result:?}, expected ok={ok:?} errors={errors:?}",
                    case.name
                ),
            }
        }
    }
}
