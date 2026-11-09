use image::RgbaImage;
use serde::Deserialize;

const CHANNEL_MAX: u8 = 255;

/// The colour of the logo itself: as drawn, with every colour flipped, or all white. Only the
/// colour changes; how see-through each pixel is stays as the logo had it.
#[derive(Debug, Clone, Copy, Default, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum LogoColor {
    #[default]
    Original,
    /// Every colour becomes its opposite, so a dark logo turns light.
    Inverted,
    /// Every visible pixel becomes white, whatever it was.
    White,
}

impl LogoColor {
    pub fn label(self) -> &'static str {
        match self {
            LogoColor::Original => "original",
            LogoColor::Inverted => "inverted",
            LogoColor::White => "white",
        }
    }
}

pub fn tint(logo: &mut RgbaImage, color: LogoColor) {
    if color == LogoColor::Original {
        return;
    }
    for pixel in logo.pixels_mut() {
        for channel in &mut pixel.0[..3] {
            *channel = match color {
                LogoColor::Inverted => CHANNEL_MAX - *channel,
                _ => CHANNEL_MAX,
            };
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::Rgba;

    fn one(colour: Rgba<u8>) -> RgbaImage {
        RgbaImage::from_pixel(1, 1, colour)
    }

    #[test]
    fn original_leaves_the_logo_alone() {
        let mut logo = one(Rgba([10, 20, 30, 200]));

        tint(&mut logo, LogoColor::Original);

        assert_eq!(*logo.get_pixel(0, 0), Rgba([10, 20, 30, 200]));
    }

    #[test]
    fn inverted_flips_every_colour_and_keeps_the_see_through() {
        let mut logo = one(Rgba([10, 20, 30, 200]));

        tint(&mut logo, LogoColor::Inverted);

        assert_eq!(*logo.get_pixel(0, 0), Rgba([245, 235, 225, 200]));
    }

    #[test]
    fn white_makes_a_dark_logo_white_and_keeps_the_see_through() {
        let mut logo = one(Rgba([0, 0, 0, 90]));

        tint(&mut logo, LogoColor::White);

        assert_eq!(*logo.get_pixel(0, 0), Rgba([255, 255, 255, 90]));
    }

    #[test]
    fn parses_from_the_frontend_name_and_has_a_label() {
        let color: LogoColor = serde_json::from_str("\"inverted\"").expect("colour");

        assert_eq!(color, LogoColor::Inverted);
        assert_eq!(LogoColor::default().label(), "original");
        assert_eq!(LogoColor::White.label(), "white");
    }
}
