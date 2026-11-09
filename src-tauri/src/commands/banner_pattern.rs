use image::{Rgba, RgbaImage};
use serde::Deserialize;

const MIN_CELLS: u32 = 2;
const MAX_CELLS: u32 = 64;

/// A plain construction over the background colour, in the spirit of racing flags.
#[derive(Debug, Clone, Copy, Default, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Pattern {
    #[default]
    None,
    Stripes,
    Diagonal,
    Checker,
}

impl Pattern {
    pub fn label(self) -> &'static str {
        match self {
            Pattern::None => "none",
            Pattern::Stripes => "stripes",
            Pattern::Diagonal => "diagonal",
            Pattern::Checker => "checker",
        }
    }
}

/// Paints every other band or square of the pattern in `second`, leaving the rest as it is.
/// `cells` is how many bands or squares fit along the longer side of the picture.
pub fn paint(canvas: &mut RgbaImage, pattern: Pattern, second: Rgba<u8>, cells: u32) {
    if pattern == Pattern::None {
        return;
    }
    let longer = canvas.width().max(canvas.height());
    let size = (longer / cells.clamp(MIN_CELLS, MAX_CELLS)).max(1);
    for (x, y, pixel) in canvas.enumerate_pixels_mut() {
        let odd = match pattern {
            Pattern::None => false,
            Pattern::Stripes => (x / size) % 2 == 1,
            Pattern::Diagonal => ((x + y) / size) % 2 == 1,
            Pattern::Checker => (x / size + y / size) % 2 == 1,
        };
        if odd {
            *pixel = second;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const BASE: Rgba<u8> = Rgba([255, 255, 255, 255]);
    const SECOND: Rgba<u8> = Rgba([0, 0, 0, 255]);

    fn painted(pattern: Pattern, cells: u32) -> RgbaImage {
        let mut canvas = RgbaImage::from_pixel(8, 8, BASE);
        paint(&mut canvas, pattern, SECOND, cells);
        canvas
    }

    #[test]
    fn no_pattern_leaves_the_colour_alone() {
        assert_eq!(painted(Pattern::None, 4), RgbaImage::from_pixel(8, 8, BASE));
    }

    #[test]
    fn stripes_alternate_across_the_picture() {
        let canvas = painted(Pattern::Stripes, 4);

        assert_eq!(*canvas.get_pixel(0, 0), BASE);
        assert_eq!(*canvas.get_pixel(2, 0), SECOND);
        assert_eq!(*canvas.get_pixel(2, 7), SECOND);
        assert_eq!(*canvas.get_pixel(4, 3), BASE);
    }

    #[test]
    fn a_checker_flips_on_every_square_in_both_directions() {
        let canvas = painted(Pattern::Checker, 4);

        assert_eq!(*canvas.get_pixel(0, 0), BASE);
        assert_eq!(*canvas.get_pixel(2, 0), SECOND);
        assert_eq!(*canvas.get_pixel(0, 2), SECOND);
        assert_eq!(*canvas.get_pixel(2, 2), BASE);
    }

    #[test]
    fn diagonal_bands_run_across_the_corner() {
        let canvas = painted(Pattern::Diagonal, 4);

        assert_eq!(*canvas.get_pixel(0, 0), BASE);
        assert_eq!(*canvas.get_pixel(1, 1), SECOND);
        assert_eq!(*canvas.get_pixel(2, 0), SECOND);
        assert_eq!(*canvas.get_pixel(3, 1), BASE);
    }

    #[test]
    fn the_count_is_kept_within_sane_bounds() {
        let few = painted(Pattern::Stripes, 0);
        let many = painted(Pattern::Stripes, 9000);

        assert_eq!(*few.get_pixel(4, 0), SECOND);
        assert_eq!(*many.get_pixel(1, 0), SECOND);
    }

    #[test]
    fn every_pattern_has_a_label() {
        let labels: Vec<_> = [
            Pattern::None,
            Pattern::Stripes,
            Pattern::Diagonal,
            Pattern::Checker,
        ]
        .map(Pattern::label)
        .to_vec();
        assert_eq!(labels, ["none", "stripes", "diagonal", "checker"]);
    }
}
