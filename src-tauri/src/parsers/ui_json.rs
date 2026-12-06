use serde_json::Value;

const BYTE_ORDER_MARK: char = '\u{feff}';

/// Parses an Assetto Corsa `ui_*.json` file.
///
/// AC's own reader tolerates raw control characters (newlines, tabs) inside
/// string literals, a leading BOM and a comma left before a closing bracket,
/// so mods in the wild ship such files. They are put right here before strict parsing.
pub fn parse_ui_json(content: &str) -> Result<Value, serde_json::Error> {
    serde_json::from_str(&without_trailing_commas(&escape_control_chars_in_strings(
        content.trim_start_matches(BYTE_ORDER_MARK),
    )))
}

/// Drops a comma that is followed only by white space and a closing `]` or `}`.
fn without_trailing_commas(content: &str) -> String {
    let chars: Vec<char> = content.chars().collect();
    let mut out = String::with_capacity(content.len());
    let mut in_string = false;
    let mut escaped = false;
    for (i, &c) in chars.iter().enumerate() {
        if in_string {
            out.push(c);
            if escaped {
                escaped = false;
            } else if c == '\\' {
                escaped = true;
            } else if c == '"' {
                in_string = false;
            }
            continue;
        }
        if c == ',' {
            let next = chars[i + 1..].iter().find(|n| !n.is_whitespace());
            if matches!(next, Some(']') | Some('}')) {
                continue;
            }
        }
        if c == '"' {
            in_string = true;
        }
        out.push(c);
    }
    out
}

fn escape_control_chars_in_strings(content: &str) -> String {
    let mut out = String::with_capacity(content.len());
    let mut in_string = false;
    let mut escaped = false;
    for c in content.chars() {
        if in_string && (c as u32) < 0x20 {
            out.push_str(&format!("\\u{:04x}", c as u32));
            continue;
        }
        out.push(c);
        if escaped {
            escaped = false;
        } else if in_string && c == '\\' {
            escaped = true;
        } else if c == '"' {
            in_string = !in_string;
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_a_comma_left_before_a_closing_bracket() {
        let v = parse_ui_json(
            "{\"tags\": [\"a\",
	\"b\",
  ],
 \"note\": \"x, ]\",
}",
        )
        .unwrap();
        assert_eq!(v["tags"], serde_json::json!(["a", "b"]));
        assert_eq!(v["note"], "x, ]");
    }

    #[test]
    fn parses_raw_newline_and_tab_inside_string() {
        let v = parse_ui_json("{\n  \"description\": \"line1\nline2\tend\"\n}").unwrap();
        assert_eq!(v["description"], "line1\nline2\tend");
    }

    #[test]
    fn parses_other_control_char_and_carriage_return() {
        let v = parse_ui_json("{\"a\": \"x\u{1}y\r\"}").unwrap();
        assert_eq!(v["a"], "x\u{1}y\r");
    }

    #[test]
    fn keeps_escaped_quotes_and_backslashes() {
        let v = parse_ui_json(r#"{"a": "say \"hi\"\\", "b": "c"}"#).unwrap();
        assert_eq!(v["a"], "say \"hi\"\\");
        assert_eq!(v["b"], "c");
    }

    #[test]
    fn escapes_control_char_after_single_escaped_quote() {
        let v = parse_ui_json("{\"a\": \"say \\\" then\nnewline\"}").unwrap();
        assert_eq!(v["a"], "say \" then\nnewline");
    }

    #[test]
    fn strips_byte_order_mark() {
        let v = parse_ui_json("\u{feff}{\"name\": \"x\"}").unwrap();
        assert_eq!(v["name"], "x");
    }

    #[test]
    fn rejects_invalid_json() {
        assert!(parse_ui_json("{\"a\": }").is_err());
    }
}
