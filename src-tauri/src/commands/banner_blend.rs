use image::imageops;
use image::{Rgba, RgbaImage};
use serde::Deserialize;

const CHANNEL_MAX: f32 = 255.0;

/// How the banner mixes with what is behind it. This is the same idea as a CSS blend mode, done
/// on the pixels because the result is saved as a PNG, not shown by a browser.
#[derive(Debug, Clone, Copy, Default, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum BlendMode {
    /// The banner covers what is behind it.
    #[default]
    Normal,
    /// Darkens: white in the banner disappears and the background shows through.
    Multiply,
    /// Lightens: black in the banner disappears and the background shows through.
    Screen,
}

impl BlendMode {
    pub fn label(self) -> &'static str {
        match self {
            BlendMode::Normal => "normal",
            BlendMode::Multiply => "multiply",
            BlendMode::Screen => "screen",
        }
    }

    fn mix(self, behind: f32, banner: f32) -> f32 {
        match self {
            BlendMode::Normal => banner,
            BlendMode::Multiply => behind * banner,
            BlendMode::Screen => 1.0 - (1.0 - behind) * (1.0 - banner),
        }
    }
}

fn blend_pixel(behind: Rgba<u8>, banner: Rgba<u8>, mode: BlendMode) -> Rgba<u8> {
    let cover = f32::from(banner.0[3]) / CHANNEL_MAX;
    let mut out = behind;
    for channel in 0..3 {
        let below = f32::from(behind.0[channel]) / CHANNEL_MAX;
        let above = f32::from(banner.0[channel]) / CHANNEL_MAX;
        let mixed = mode.mix(below, above);
        let value = below + (mixed - below) * cover;
        out.0[channel] = (value * CHANNEL_MAX).round().clamp(0.0, CHANNEL_MAX) as u8;
    }
    out
}

/// Lays the banner on the canvas at the offset. The offset can be negative; whatever falls
/// outside the canvas is dropped.
pub fn composite(canvas: &mut RgbaImage, banner: &RgbaImage, dx: i64, dy: i64, mode: BlendMode) {
    if mode == BlendMode::Normal {
        imageops::overlay(canvas, banner, dx, dy);
        return;
    }
    for (x, y, source) in banner.enumerate_pixels() {
        let (cx, cy) = (i64::from(x) + dx, i64::from(y) + dy);
        if cx < 0 || cy < 0 || cx >= i64::from(canvas.width()) || cy >= i64::from(canvas.height()) {
            continue;
        }
        let target = canvas.get_pixel_mut(cx as u32, cy as u32);
        *target = blend_pixel(*target, *source, mode);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const RED: Rgba<u8> = Rgba([200, 0, 0, 255]);
    const WHITE: Rgba<u8> = Rgba([255, 255, 255, 255]);
    const BLACK: Rgba<u8> = Rgba([0, 0, 0, 255]);
    const GREY: Rgba<u8> = Rgba([128, 128, 128, 255]);

    fn one(colour: Rgba<u8>) -> RgbaImage {
        RgbaImage::from_pixel(1, 1, colour)
    }

    fn on(behind: Rgba<u8>, banner: Rgba<u8>, mode: BlendMode) -> Rgba<u8> {
        let mut canvas = one(behind);
        composite(&mut canvas, &one(banner), 0, 0, mode);
        *canvas.get_pixel(0, 0)
    }

    #[test]
    fn normal_covers_what_is_behind() {
        assert_eq!(on(RED, WHITE, BlendMode::Normal), WHITE);
    }

    #[test]
    fn multiply_lets_a_white_banner_background_disappear() {
        assert_eq!(on(RED, WHITE, BlendMode::Multiply), RED);
    }

    #[test]
    fn multiply_keeps_black_black() {
        assert_eq!(on(RED, BLACK, BlendMode::Multiply), BLACK);
    }

    #[test]
    fn screen_lets_a_black_banner_background_disappear() {
        assert_eq!(on(RED, BLACK, BlendMode::Screen), RED);
    }

    #[test]
    fn screen_keeps_white_white() {
        assert_eq!(on(RED, WHITE, BlendMode::Screen), WHITE);
    }

    #[test]
    fn multiply_with_grey_darkens_by_half() {
        let out = on(WHITE, GREY, BlendMode::Multiply);

        assert_eq!(out, GREY);
    }

    #[test]
    fn a_see_through_pixel_leaves_the_background_alone() {
        let clear = Rgba([0, 0, 0, 0]);

        assert_eq!(on(RED, clear, BlendMode::Multiply), RED);
        assert_eq!(on(RED, clear, BlendMode::Screen), RED);
    }

    #[test]
    fn half_see_through_mixes_halfway() {
        let half_black = Rgba([0, 0, 0, 128]);

        let out = on(WHITE, half_black, BlendMode::Multiply);

        assert!((i32::from(out.0[0]) - 127).abs() <= 1);
    }

    #[test]
    fn a_banner_hanging_off_the_canvas_is_trimmed_not_a_crash() {
        let mut canvas = RgbaImage::from_pixel(2, 2, RED);
        let banner = RgbaImage::from_pixel(4, 4, WHITE);

        composite(&mut canvas, &banner, -1, -1, BlendMode::Screen);
        composite(&mut canvas, &banner, 5, 5, BlendMode::Screen);

        assert_eq!(*canvas.get_pixel(0, 0), WHITE);
    }

    #[test]
    fn parses_from_the_frontend_name() {
        let mode: BlendMode = serde_json::from_str("\"multiply\"").expect("mode");

        assert_eq!(mode, BlendMode::Multiply);
        assert_eq!(BlendMode::default().label(), "normal");
    }
}
