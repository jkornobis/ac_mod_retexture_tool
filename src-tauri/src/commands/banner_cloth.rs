use image::RgbaImage;
use serde::Deserialize;
use std::f64::consts::TAU;

const DARKEST: f64 = 0.4;
/// Folds partly cancel each other, so their sum is boosted to use the whole range.
const GAIN: f64 = 1.8;
/// How much of the range sits below full light, so a lit fold peaks at white.
const SHADE_SHARE: f64 = 0.9;
const CALM_RANGE: f64 = 0.22;
const WINDY_RANGE: f64 = 0.38;
/// Satin and flutter never go darker than this: soft cloth, not stripes.
const CLOTH_DEPTH: f64 = 0.4;
const LIGHT: (f64, f64) = (0.9, 0.44);

/// How big the folds are and how they are drawn out; the same cloth, seen nearer or from the side.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Drape {
    /// 1 is as designed; 2 makes every fold twice as broad, so the cloth is simpler.
    pub zoom: f64,
    /// -1 draws the folds out tall, 0 leaves them, 1 draws them out wide.
    pub stretch: f64,
}

impl Default for Drape {
    fn default() -> Self {
        Drape {
            zoom: 1.0,
            stretch: 0.0,
        }
    }
}

pub const MIN_ZOOM: f64 = 0.5;
pub const MAX_ZOOM: f64 = 4.0;

/// One fold: how many times it repeats across and down, how strong it is and where it starts.
struct Fold {
    across: f64,
    down: f64,
    strength: f64,
    phase: f64,
}

const fn fold(across: f64, down: f64, strength: f64, phase: f64) -> Fold {
    Fold {
        across,
        down,
        strength,
        phase,
    }
}

/// How the cloth hangs.
#[derive(Debug, Clone, Copy, Default, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum ClothStyle {
    /// Broad, soft sweeps of satin with a few S-curved bands, like cloth laid out on a table.
    #[default]
    #[serde(alias = "waves")]
    Satin,
    /// A flag in the wind: ridges fan out from the pole and grow toward the free end.
    #[serde(alias = "crumpled")]
    Flutter,
    /// Folds running across the corner.
    Diagonal,
}

impl ClothStyle {
    pub fn label(self) -> &'static str {
        match self {
            ClothStyle::Satin => "satin",
            ClothStyle::Flutter => "flutter",
            ClothStyle::Diagonal => "diagonal",
        }
    }
}

const DIAGONAL_CALM: [Fold; 2] = [fold(0.8, 0.8, 1.0, 0.0), fold(1.7, 1.5, 0.5, 1.3)];
const DIAGONAL_STEADY: [Fold; 2] = [fold(2.0, 2.0, 1.0, 0.5), fold(3.1, 2.7, 0.4, 2.0)];
const DIAGONAL_GUSTY: [Fold; 3] = [
    fold(4.0, 3.8, 1.0, 0.0),
    fold(5.5, 5.0, 0.7, 1.1),
    fold(7.0, 6.5, 0.4, 2.3),
];

/// The folds for a given wind, 0 (soft) to 1 (windy): the calm folds, plus the steady ones in
/// proportion to the wind and the gusty creases in proportion to its square.
fn folds(style: ClothStyle, windy: f64) -> Vec<Fold> {
    let scaled = |set: &[Fold], weight: f64| {
        set.iter()
            .map(|f| fold(f.across, f.down, f.strength * weight, f.phase))
            .collect::<Vec<_>>()
    };
    let [calm, steady, gusty]: [&[Fold]; 3] = match style {
        ClothStyle::Diagonal => [&DIAGONAL_CALM, &DIAGONAL_STEADY, &DIAGONAL_GUSTY],
        _ => [&[], &[], &[]],
    };
    let mut all = scaled(calm, 1.0);
    all.extend(scaled(steady, windy));
    all.extend(scaled(gusty, windy * windy));
    all
}

/// How lit the cloth is at a point: 1 where it faces the light, darker where a fold turns away.
fn light_at(folds: &[Fold], range: f64, x: f64, y: f64) -> f64 {
    let (mut slope, mut reach) = (0.0, 0.0);
    for f in folds {
        let angle = TAU * (f.across * x + f.down * y) + f.phase;
        let gradient = f.strength * TAU * (f.across * LIGHT.0 + f.down * LIGHT.1);
        slope += gradient * angle.cos();
        reach += gradient.abs();
    }
    (1.0 - SHADE_SHARE * range + range * GAIN * slope / reach).clamp(DARKEST, 1.0)
}

/// A smooth height field for the cloth: lit where it slopes toward the light, dark where it turns
/// away. `x` and `y` are in cloth units; `u_per_x` turns `x` into the share of the width.
struct Field {
    style: ClothStyle,
    windy: f64,
    u_per_x: f64,
}

impl Field {
    fn height(&self, x: f64, y: f64) -> f64 {
        let windy = self.windy;
        match self.style {
            ClothStyle::Satin => {
                let warp = 0.2 * (TAU * (0.8 * x + 0.3 * y) + 0.6).sin()
                    + (0.06 + 0.05 * windy) * (TAU * (1.7 * x - 0.5 * y) + 2.1).sin();
                let band = (TAU * (1.5 * y + 0.2 * x + warp)).sin();
                let second =
                    (0.2 + 0.2 * windy) * (TAU * (2.6 * y - 0.35 * x + 1.8 * warp) + 1.3).sin();
                (band + second) / (TAU * 1.5)
            }
            ClothStyle::Flutter => {
                let u = (x * self.u_per_x).clamp(0.0, 1.0);
                let reach = 0.12 + 0.88 * u.powf(0.8);
                let sway = 0.12 * (TAU * (1.2 * y + 0.4 * x) + 0.5).sin();
                let ridge_count = 1.4 + 1.0 * windy;
                let main = (TAU * (ridge_count * x + 0.55 * y + sway)).sin();
                let fine = (0.12 + 0.25 * windy)
                    * (TAU * (2.0 * ridge_count * x + 1.1 * y + 2.0 * sway) + 1.2).sin();
                let roll = 0.35 * (TAU * (0.6 * x - 0.9 * y) + 0.4).sin();
                reach * (main + fine + roll) / (TAU * ridge_count)
            }
            ClothStyle::Diagonal => 0.0,
        }
    }

    /// How much the surface rises toward the light at a point.
    fn toward_light(&self, x: f64, y: f64) -> f64 {
        const STEP: f64 = 0.004;
        let dx = (self.height(x + STEP, y) - self.height(x - STEP, y)) / (2.0 * STEP);
        let dy = (self.height(x, y + STEP) - self.height(x, y - STEP)) / (2.0 * STEP);
        dx * LIGHT.0 + dy * LIGHT.1
    }

    /// The lowest and highest slope over a coarse grid, so the shading can use its whole range.
    fn slopes(&self, width_units: f64, height_units: f64) -> (f64, f64) {
        const GRID: u32 = 32;
        let (mut low, mut high) = (f64::MAX, f64::MIN);
        for i in 0..GRID {
            for j in 0..GRID {
                let x = width_units * f64::from(i) / f64::from(GRID);
                let y = height_units * f64::from(j) / f64::from(GRID);
                let slope = self.toward_light(x, y);
                low = low.min(slope);
                high = high.max(slope);
            }
        }
        (low, high)
    }
}

/// Multiplies cloth folds over the picture, so white stays white where the cloth catches the
/// light and darkens in the creases. `windy` runs from 0, a calm flag, to 1, a strong wind; the
/// folds scale with the texture, whatever its shape.
pub fn shade(canvas: &mut RgbaImage, style: ClothStyle, windy: f64, drape: Drape) {
    let windy = windy.clamp(0.0, 1.0);
    let range = CALM_RANGE + WINDY_RANGE * windy;
    let zoom = drape.zoom.clamp(MIN_ZOOM, MAX_ZOOM);
    let wide = 2f64.powf(drape.stretch.clamp(-1.0, 1.0));
    let (width, height) = (f64::from(canvas.width()), f64::from(canvas.height()));
    let unit = (width * height).sqrt() * zoom;
    let to_light = |x: f64, y: f64| (x / (unit * wide), y / unit);
    if style == ClothStyle::Diagonal {
        let folds = folds(style, windy);
        for (x, y, pixel) in canvas.enumerate_pixels_mut() {
            let (cx, cy) = to_light(f64::from(x), f64::from(y));
            let light = light_at(&folds, range, cx, cy);
            for channel in &mut pixel.0[..3] {
                *channel = (f64::from(*channel) * light).round() as u8;
            }
        }
        return;
    }
    let field = Field {
        style,
        windy,
        u_per_x: unit * wide / width,
    };
    // The surface facing the light stays at full light; the wind deepens the folds that turn away.
    let (low, high) = field.slopes(width / (unit * wide), height / unit);
    let span = (high - low).max(1e-6);
    let darkening = (range * GAIN * (0.5 + 0.5 * windy)).min(CLOTH_DEPTH);
    for (x, y, pixel) in canvas.enumerate_pixels_mut() {
        let (cx, cy) = to_light(f64::from(x), f64::from(y));
        let away = ((high - field.toward_light(cx, cy)) / span).clamp(0.0, 1.0);
        let eased = away * away * (3.0 - 2.0 * away);
        let light = (1.0 - darkening * eased).clamp(DARKEST, 1.0);
        for channel in &mut pixel.0[..3] {
            *channel = (f64::from(*channel) * light).round() as u8;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::Rgba;

    const WHITE: Rgba<u8> = Rgba([255, 255, 255, 255]);

    fn white(width: u32, height: u32) -> RgbaImage {
        RgbaImage::from_pixel(width, height, WHITE)
    }

    fn darkest(canvas: &RgbaImage) -> u8 {
        canvas.pixels().map(|p| p.0[0]).min().expect("pixel")
    }

    #[test]
    fn a_calm_flag_still_has_folds_and_keeps_its_alpha() {
        let mut canvas = white(128, 64);
        canvas.put_pixel(0, 0, Rgba([255, 255, 255, 0]));

        shade(&mut canvas, ClothStyle::Satin, 0.0, Drape::default());

        assert!(darkest(&canvas) < 255);
        assert_eq!(canvas.get_pixel(0, 0).0[3], 0);
    }

    #[test]
    fn a_stronger_wind_makes_deeper_creases() {
        let mut calm = white(256, 128);
        let mut windy = white(256, 128);

        shade(&mut calm, ClothStyle::Satin, 0.0, Drape::default());
        shade(&mut windy, ClothStyle::Satin, 1.0, Drape::default());

        assert!(darkest(&windy) < darkest(&calm));
    }

    #[test]
    fn creases_never_go_darker_than_the_floor() {
        let mut canvas = white(128, 128);

        shade(&mut canvas, ClothStyle::Flutter, 1.0, Drape::default());

        let floor = (255.0 * DARKEST).floor() as u8;
        assert!(darkest(&canvas) >= floor);
    }

    #[test]
    fn a_folded_flag_keeps_its_colour_in_the_light() {
        let mut canvas = RgbaImage::from_pixel(64, 64, Rgba([200, 20, 20, 255]));

        shade(&mut canvas, ClothStyle::Satin, 0.3, Drape::default());

        let brightest = canvas.pixels().map(|p| p.0[0]).max().expect("pixel");
        assert!(brightest >= 195);
        assert!(canvas.pixels().all(|p| p.0[1] <= 20));
    }

    #[test]
    fn a_wind_outside_the_range_is_kept_in_it() {
        let mut low = white(64, 32);
        let mut zero = white(64, 32);
        let mut high = white(64, 32);
        let mut one = white(64, 32);

        shade(&mut low, ClothStyle::Satin, -5.0, Drape::default());
        shade(&mut zero, ClothStyle::Satin, 0.0, Drape::default());
        shade(&mut high, ClothStyle::Satin, 9.0, Drape::default());
        shade(&mut one, ClothStyle::Satin, 1.0, Drape::default());

        assert_eq!(low, zero);
        assert_eq!(high, one);
    }

    #[test]
    fn each_style_folds_the_cloth_its_own_way() {
        let shaded = |style| {
            let mut canvas = white(128, 128);
            shade(&mut canvas, style, 0.7, Drape::default());
            canvas
        };

        let (waves, diagonal, crumpled) = (
            shaded(ClothStyle::Satin),
            shaded(ClothStyle::Diagonal),
            shaded(ClothStyle::Flutter),
        );

        assert_ne!(waves, diagonal);
        assert_ne!(waves, crumpled);
        assert_ne!(diagonal, crumpled);
    }

    #[test]
    fn a_strong_wind_makes_a_clearly_visible_crease() {
        let mut canvas = white(256, 128);

        shade(&mut canvas, ClothStyle::Satin, 1.0, Drape::default());

        assert!(darkest(&canvas) < 170);
    }

    #[test]
    fn zooming_in_makes_broader_folds_and_stretching_changes_their_shape() {
        let shaded = |drape| {
            let mut canvas = white(256, 128);
            shade(&mut canvas, ClothStyle::Satin, 0.7, drape);
            canvas
        };
        let plain = shaded(Drape::default());
        let near = shaded(Drape {
            zoom: 2.5,
            stretch: 0.0,
        });
        let wide = shaded(Drape {
            zoom: 1.0,
            stretch: 1.0,
        });

        assert_ne!(plain, near);
        assert_ne!(plain, wide);
        let changes = |c: &RgbaImage| {
            (1..256)
                .filter(|&x| c.get_pixel(x, 60).0[0].abs_diff(c.get_pixel(x - 1, 60).0[0]) > 0)
                .count()
        };
        assert!(changes(&near) <= changes(&plain));
    }

    #[test]
    fn the_old_style_names_still_load_as_their_replacements() {
        let satin: ClothStyle = serde_json::from_str("\"waves\"").expect("style");
        let flutter: ClothStyle = serde_json::from_str("\"crumpled\"").expect("style");

        assert_eq!((satin, flutter), (ClothStyle::Satin, ClothStyle::Flutter));
    }

    #[test]
    fn a_flag_in_the_wind_ripples_more_toward_its_free_end() {
        let mut canvas = white(256, 128);
        shade(&mut canvas, ClothStyle::Flutter, 0.8, Drape::default());

        let spread = |from: u32, to: u32| {
            let values: Vec<u8> = (from..to).map(|x| canvas.get_pixel(x, 64).0[0]).collect();
            values.iter().max().copied().unwrap_or(0) - values.iter().min().copied().unwrap_or(0)
        };
        assert!(spread(180, 256) > spread(0, 76));
    }

    /// Mean brightness over an 8 by 4 grid: a coarse picture of the whole drape.
    fn signature(canvas: &RgbaImage) -> Vec<u8> {
        let (cols, rows) = (8u32, 4u32);
        let (cw, ch) = (canvas.width() / cols, canvas.height() / rows);
        let mut out = Vec::new();
        for r in 0..rows {
            for c in 0..cols {
                let mut sum = 0u32;
                for y in 0..ch {
                    for x in 0..cw {
                        sum += u32::from(canvas.get_pixel(c * cw + x, r * ch + y).0[0]);
                    }
                }
                out.push((sum / (cw * ch)) as u8);
            }
        }
        out
    }

    /// Reference drapes: if tuning a style changes how the cloth looks, this fails, so the change
    /// is a decision and not an accident. Update the numbers when the change is meant.
    #[test]
    fn each_style_still_drapes_the_way_it_was_approved() {
        const TOLERANCE: u8 = 4;
        let approved: [(ClothStyle, [u8; 32]); 3] = [
            (
                ClothStyle::Satin,
                [
                    200, 208, 206, 199, 214, 227, 180, 195, 200, 208, 199, 201, 201, 173, 209, 213,
                    218, 209, 200, 202, 203, 217, 234, 207, 213, 193, 209, 225, 224, 220, 192, 204,
                ],
            ),
            (
                ClothStyle::Flutter,
                [
                    202, 191, 220, 201, 182, 216, 212, 178, 201, 192, 218, 203, 178, 226, 202, 171,
                    201, 189, 222, 195, 189, 227, 174, 219, 196, 204, 210, 178, 229, 199, 173, 236,
                ],
            ),
            (
                ClothStyle::Diagonal,
                [
                    138, 154, 184, 109, 157, 197, 172, 169, 154, 184, 112, 153, 196, 176, 165, 176,
                    182, 117, 148, 196, 178, 162, 174, 137, 123, 143, 196, 179, 163, 171, 137, 148,
                ],
            ),
        ];

        for (style, expected) in approved {
            let mut canvas = white(128, 64);
            shade(&mut canvas, style, 0.5, Drape::default());
            for (i, (got, want)) in signature(&canvas).iter().zip(expected).enumerate() {
                assert!(
                    got.abs_diff(want) <= TOLERANCE,
                    "{style:?} cell {i}: {got} against the approved {want}"
                );
            }
        }
    }

    #[test]
    fn every_style_has_a_label() {
        let labels =
            [ClothStyle::Satin, ClothStyle::Flutter, ClothStyle::Diagonal].map(ClothStyle::label);
        assert_eq!(labels, ["satin", "flutter", "diagonal"]);
    }
}
