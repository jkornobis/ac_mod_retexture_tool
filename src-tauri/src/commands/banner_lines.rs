use image::RgbaImage;
use serde::Deserialize;
use std::f64::consts::{PI, TAU};

/// How many lines a ribbon holds when the user has not chosen.
pub const DEFAULT_COUNT: u32 = 48;
const LINE_WIDTH: f64 = 0.0016;
pub const MIN_COUNT: u32 = 6;
pub const MAX_COUNT: u32 = 120;
const MIN_LINE_WIDTH: f64 = 1.2;
const SWING: f64 = 0.28;
const TWIST: f64 = 1.3;
const HIGHLIGHT: f64 = 0.45;
const SHADOW: f64 = 0.35;

/// Fine lines laid into the background as a relief, with the pattern and under the flag and logo.
#[derive(Debug, Clone, Copy, Default, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum LineStyle {
    /// No lines.
    #[default]
    None,
    /// One ribbon that twists across: the lines pinch together and spread apart.
    Ribbon,
    /// Gentle parallel waves that fill the whole height.
    Streams,
    /// Two ribbons crossing each other.
    Crossing,
}

impl LineStyle {
    pub fn label(self) -> &'static str {
        match self {
            LineStyle::None => "none",
            LineStyle::Ribbon => "ribbon",
            LineStyle::Streams => "streams",
            LineStyle::Crossing => "crossing",
        }
    }
}

/// Where a ribbon's two edge curves sit at `u` across the flag, as a share of the height.
struct Edges {
    top: fn(f64, f64) -> f64,
    bottom: fn(f64, f64) -> f64,
    phase: f64,
    share: f64,
}

fn ribbon_top(u: f64, phase: f64) -> f64 {
    0.55 + SWING * (TAU * 0.8 * u + phase).sin()
}

fn ribbon_bottom(u: f64, phase: f64) -> f64 {
    0.55 + SWING * (TAU * 0.8 * u + phase + TWIST).sin()
}

fn stream_top(u: f64, phase: f64) -> f64 {
    0.2 + 0.05 * (TAU * 1.5 * u + phase).sin()
}

fn stream_bottom(u: f64, phase: f64) -> f64 {
    0.8 + 0.05 * (TAU * 1.5 * u + phase + 0.8).sin()
}

fn ribbons(style: LineStyle) -> Vec<Edges> {
    let ribbon = |phase, share| Edges {
        top: ribbon_top,
        bottom: ribbon_bottom,
        phase,
        share,
    };
    match style {
        LineStyle::None => vec![],
        LineStyle::Ribbon => vec![ribbon(0.6, 1.0)],
        LineStyle::Streams => vec![Edges {
            top: stream_top,
            bottom: stream_bottom,
            phase: 0.0,
            share: 1.0,
        }],
        LineStyle::Crossing => vec![ribbon(0.6, 0.5), ribbon(3.4, 0.5)],
    }
}

/// Adds one thin line to the mask, fading at both ends and thinner where it climbs steeply.
fn draw_line(mask: &mut [f32], size: (u32, u32), curve: &dyn Fn(f64) -> f64) {
    let (width, height) = size;
    let thickness = (f64::from(height) * LINE_WIDTH).max(MIN_LINE_WIDTH);
    let at = |x: u32| curve(f64::from(x) / f64::from(width)) * f64::from(height);
    for x in 0..width {
        let fade = (PI * f64::from(x) / f64::from(width)).sin().max(0.0).sqrt();
        let (here, next) = (at(x), at((x + 1).min(width)));
        let slope = next - here;
        let reach = thickness + slope.abs();
        let first = (here.min(next) - reach).floor().max(0.0) as u32;
        let last = ((here.max(next) + reach).ceil() as u32).min(height - 1);
        for y in first..=last {
            let distance =
                (f64::from(y) + 0.5 - (here + next) / 2.0).abs() / (1.0 + slope * slope).sqrt();
            let cover = (thickness / 2.0 + 0.5 - distance).clamp(0.0, 1.0) * fade;
            let cell = &mut mask[(y * width + x) as usize];
            *cell = (*cell + cover as f32).min(1.0);
        }
    }
}

/// How much of each pixel a line covers, 0 to 1, row by row.
/// `count` is the lines in a full ribbon; `shift` slides them down by that share of the height.
fn mask(style: LineStyle, (width, height): (u32, u32), count: u32, shift: f64) -> Vec<f32> {
    let mut mask = vec![0.0; (width * height) as usize];
    for edges in ribbons(style) {
        let count = ((f64::from(count) * edges.share).round() as u32).max(2);
        for i in 0..count {
            let t = (f64::from(i) + 0.5) / f64::from(count);
            let curve = |u: f64| {
                (edges.top)(u, edges.phase) * (1.0 - t) + (edges.bottom)(u, edges.phase) * t + shift
            };
            draw_line(&mut mask, (width, height), &curve);
        }
    }
    mask
}

/// Raises the lines like a relief: each catches the light on one side and casts a soft shadow on
/// the other, so they read as ridges in the cloth and not as ink on top of it.
pub fn emboss(canvas: &mut RgbaImage, style: LineStyle, count: u32, shift: f64) {
    if style == LineStyle::None {
        return;
    }
    let (width, height) = canvas.dimensions();
    let lines = mask(
        style,
        (width, height),
        count.clamp(MIN_COUNT, MAX_COUNT),
        shift.clamp(-1.0, 1.0),
    );
    for (x, y, pixel) in canvas.enumerate_pixels_mut() {
        let at = |dx: u32, dy: u32| -> f64 {
            match (x.checked_sub(dx), y.checked_sub(dy)) {
                (Some(px), Some(py)) => f64::from(lines[(py * width + px) as usize]),
                _ => 0.0,
            }
        };
        let ridge = at(0, 0);
        let shadow = at(1, 1) * (1.0 - ridge);
        for channel in &mut pixel.0[..3] {
            let dark = f64::from(*channel) * (1.0 - SHADOW * shadow);
            *channel = (dark + (255.0 - dark) * HIGHLIGHT * ridge)
                .round()
                .clamp(0.0, 255.0) as u8;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::Rgba;

    const NAVY: Rgba<u8> = Rgba([20, 40, 90, 255]);

    fn navy(width: u32, height: u32) -> RgbaImage {
        RgbaImage::from_pixel(width, height, NAVY)
    }

    #[test]
    fn no_lines_leave_the_picture_alone() {
        let mut canvas = navy(64, 32);

        emboss(&mut canvas, LineStyle::None, DEFAULT_COUNT, 0.0);

        assert!(canvas.pixels().all(|p| *p == NAVY));
    }

    #[test]
    fn every_style_raises_a_relief_and_keeps_alpha() {
        for style in [LineStyle::Ribbon, LineStyle::Streams, LineStyle::Crossing] {
            let mut canvas = navy(160, 80);
            canvas.put_pixel(0, 0, Rgba([20, 40, 90, 0]));

            emboss(&mut canvas, style, DEFAULT_COUNT, 0.0);

            let brightest = canvas.pixels().map(|p| p.0[2]).max().expect("pixel");
            let darkest = canvas.pixels().map(|p| p.0[2]).min().expect("pixel");
            assert!(brightest > NAVY.0[2], "{style:?} has no highlight");
            assert!(darkest < NAVY.0[2], "{style:?} has no shadow");
            assert_eq!(canvas.get_pixel(0, 0).0[3], 0, "{style:?}");
        }
    }

    #[test]
    fn the_lines_fade_out_at_the_flag_edges() {
        let lines = mask(LineStyle::Streams, (256, 128), DEFAULT_COUNT, 0.0);
        let column = |x: usize| (0..128).map(|y| lines[y * 256 + x]).sum::<f32>();

        assert!(column(0) < column(128));
    }

    #[test]
    fn each_style_draws_differently() {
        let ribbon = mask(LineStyle::Ribbon, (128, 64), DEFAULT_COUNT, 0.0);

        assert_ne!(
            ribbon,
            mask(LineStyle::Streams, (128, 64), DEFAULT_COUNT, 0.0)
        );
        assert_ne!(
            ribbon,
            mask(LineStyle::Crossing, (128, 64), DEFAULT_COUNT, 0.0)
        );
    }

    #[test]
    fn more_lines_cover_more_and_a_shift_moves_them_down() {
        let size = (128, 64);
        let covered = |m: &[f32]| m.iter().sum::<f32>();
        let few = mask(LineStyle::Streams, size, 12, 0.0);
        let many = mask(LineStyle::Streams, size, 96, 0.0);
        assert!(covered(&many) > covered(&few));

        let centre_row = |m: &[f32], rows: std::ops::Range<usize>| {
            rows.map(|y| (0..128).map(|x| m[y * 128 + x]).sum::<f32>())
                .sum::<f32>()
        };
        let moved = mask(LineStyle::Ribbon, size, 48, 0.3);
        let still = mask(LineStyle::Ribbon, size, 48, 0.0);
        assert!(centre_row(&moved, 40..64) > centre_row(&still, 40..64));
    }

    /// Share of each cell of an 8 by 4 grid that the lines cover, in percent.
    fn coverage(style: LineStyle) -> Vec<u32> {
        let lines = mask(style, (128, 64), DEFAULT_COUNT, 0.0);
        let mut out = Vec::new();
        for r in 0..4usize {
            for c in 0..8usize {
                let mut sum = 0.0f32;
                for y in 0..16usize {
                    for x in 0..16usize {
                        sum += lines[(r * 16 + y) * 128 + c * 16 + x];
                    }
                }
                out.push((sum / 256.0 * 100.0).round() as u32);
            }
        }
        out
    }

    /// Reference line layouts: a change to where the lines run has to be a decision.
    #[test]
    fn each_style_still_lays_its_lines_the_way_it_was_approved() {
        const TOLERANCE: u32 = 3;
        let approved: [(LineStyle, [u32; 32]); 3] = [
            (
                LineStyle::Ribbon,
                [
                    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 21, 73, 82, 32, 81, 69, 7, 52, 98, 61, 5, 0, 5,
                    52, 21, 33, 15, 0, 0, 0, 0, 0,
                ],
            ),
            (
                LineStyle::Streams,
                [
                    4, 2, 18, 37, 37, 17, 2, 6, 58, 99, 100, 100, 100, 100, 100, 70, 58, 99, 100,
                    100, 100, 100, 100, 70, 22, 30, 11, 3, 18, 37, 36, 13,
                ],
            ),
            (
                LineStyle::Crossing,
                [
                    0, 0, 0, 0, 0, 0, 0, 0, 39, 45, 87, 75, 80, 31, 79, 52, 6, 50, 97, 89, 85, 25,
                    22, 84, 20, 32, 13, 1, 26, 29, 27, 21,
                ],
            ),
        ];

        for (style, expected) in approved {
            for (i, (got, want)) in coverage(style).iter().zip(expected).enumerate() {
                assert!(
                    got.abs_diff(want) <= TOLERANCE,
                    "{style:?} cell {i}: {got}% against the approved {want}%"
                );
            }
        }
    }

    #[test]
    fn parses_from_the_frontend_name() {
        let style: LineStyle = serde_json::from_str("\"crossing\"").expect("style");

        assert_eq!(style, LineStyle::Crossing);
        assert_eq!(LineStyle::default().label(), "none");
    }
}
