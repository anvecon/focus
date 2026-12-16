//! Draws the tray badge: a rounded colored square with the minutes left, or a
//! gray square with a pause sign. Text uses the system's Segoe UI Bold at run
//! time (no font ships with the app); without it the caller falls back to the
//! app icon.

use ab_glyph::{point, Font, FontVec, PxScale, ScaleFont};

pub const SIZE: u32 = 32;
const RADIUS: f32 = 8.0;
const PAUSED_RGB: [u8; 3] = [0x6b, 0x72, 0x80];

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Badge {
    Minutes { rgb: [u8; 3], minutes: u32 },
    Paused,
}

pub struct Painter {
    font: Option<FontVec>,
}

impl Painter {
    pub fn load() -> Self {
        let dir = std::env::var("WINDIR").unwrap_or_else(|_| "C:\\Windows".into());
        let font = ["segoeuib.ttf", "arialbd.ttf"]
            .iter()
            .find_map(|f| std::fs::read(format!("{dir}\\Fonts\\{f}")).ok())
            .and_then(|bytes| FontVec::try_from_vec(bytes).ok());
        Self { font }
    }

    #[cfg(test)]
    fn without_font() -> Self {
        Self { font: None }
    }

    /// Straight-alpha RGBA, SIZE x SIZE. None when a needed font is missing.
    pub fn render(&self, badge: Badge) -> Option<Vec<u8>> {
        let rgb = match badge {
            Badge::Minutes { rgb, .. } => rgb,
            Badge::Paused => PAUSED_RGB,
        };
        let mut px = rounded_square(rgb);
        match badge {
            Badge::Paused => {
                fill_rect(&mut px, 10, 9, 4, 14);
                fill_rect(&mut px, 18, 9, 4, 14);
            }
            Badge::Minutes { minutes, .. } => draw_label(&mut px, self.font.as_ref()?, &label(minutes))?,
        }
        Some(px)
    }
}

/// "1".."99", then whole hours ("2h") so the badge never needs three digits.
pub fn label(minutes: u32) -> String {
    if minutes < 100 {
        minutes.to_string()
    } else {
        format!("{}h", minutes.div_ceil(60))
    }
}

fn rounded_square(rgb: [u8; 3]) -> Vec<u8> {
    let s = SIZE as f32;
    let half = s / 2.0 - 0.5;
    let mut px = vec![0u8; (SIZE * SIZE * 4) as usize];
    for y in 0..SIZE {
        for x in 0..SIZE {
            // Signed distance from the pixel centre to the rounded square.
            let qx = ((x as f32 + 0.5) - s / 2.0).abs() - (half - RADIUS);
            let qy = ((y as f32 + 0.5) - s / 2.0).abs() - (half - RADIUS);
            let outside = (qx.max(0.0).powi(2) + qy.max(0.0).powi(2)).sqrt();
            let d = outside + qx.max(qy).min(0.0) - RADIUS;
            let cov = (0.5 - d).clamp(0.0, 1.0);
            let i = ((y * SIZE + x) * 4) as usize;
            px[i..i + 3].copy_from_slice(&rgb);
            px[i + 3] = (cov * 255.0).round() as u8;
        }
    }
    px
}

/// Blend white over the square with the given coverage.
fn blend_white(px: &mut [u8], x: i32, y: i32, cov: f32) {
    if x < 0 || y < 0 || x >= SIZE as i32 || y >= SIZE as i32 || cov <= 0.0 {
        return;
    }
    let i = ((y as u32 * SIZE + x as u32) * 4) as usize;
    let c = cov.min(1.0);
    for ch in &mut px[i..i + 3] {
        *ch = (*ch as f32 * (1.0 - c) + 255.0 * c).round() as u8;
    }
}

fn fill_rect(px: &mut [u8], x: i32, y: i32, w: i32, h: i32) {
    for yy in y..y + h {
        for xx in x..x + w {
            blend_white(px, xx, yy, 1.0);
        }
    }
}

fn draw_label(px: &mut [u8], font: &FontVec, text: &str) -> Option<()> {
    let size = match text.chars().count() {
        1 => 24.0,
        2 => 21.0,
        _ => 16.0,
    };
    let scaled = font.as_scaled(PxScale::from(size));
    // Lay out on baseline 0, then centre the ink box in the square.
    let mut caret = 0.0;
    let mut glyphs = Vec::new();
    for ch in text.chars() {
        let id = scaled.glyph_id(ch);
        glyphs.push(id.with_scale_and_position(PxScale::from(size), point(caret, 0.0)));
        caret += scaled.h_advance(id);
    }
    let outlined: Vec<_> = glyphs.into_iter().filter_map(|g| font.outline_glyph(g)).collect();
    let (mut x0, mut y0, mut x1, mut y1) = (f32::MAX, f32::MAX, f32::MIN, f32::MIN);
    for g in &outlined {
        let b = g.px_bounds();
        x0 = x0.min(b.min.x);
        y0 = y0.min(b.min.y);
        x1 = x1.max(b.max.x);
        y1 = y1.max(b.max.y);
    }
    if outlined.is_empty() {
        return None;
    }
    let dx = ((SIZE as f32 - (x1 - x0)) / 2.0 - x0).round() as i32;
    let dy = ((SIZE as f32 - (y1 - y0)) / 2.0 - y0).round() as i32;
    for g in &outlined {
        let b = g.px_bounds();
        g.draw(|gx, gy, c| blend_white(px, b.min.x as i32 + gx as i32 + dx, b.min.y as i32 + gy as i32 + dy, c));
    }
    Some(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn labels_stay_short() {
        assert_eq!(label(1), "1");
        assert_eq!(label(99), "99");
        assert_eq!(label(100), "2h");
        assert_eq!(label(180), "3h");
    }

    #[test]
    fn paused_badge_needs_no_font() {
        let px = Painter::without_font().render(Badge::Paused).unwrap();
        assert_eq!(px.len(), (SIZE * SIZE * 4) as usize);
        // Corner is transparent, centre of a bar is white.
        assert_eq!(px[3], 0);
        let i = ((15 * SIZE + 11) * 4) as usize;
        assert_eq!(&px[i..i + 4], &[255, 255, 255, 255]);
    }

    #[test]
    fn minutes_badge_without_font_falls_back() {
        let p = Painter::without_font();
        assert!(p.render(Badge::Minutes { rgb: [0, 0, 0], minutes: 5 }).is_none());
    }

    #[test]
    fn minutes_badge_draws_white_text_with_system_font() {
        let p = Painter::load();
        if p.font.is_none() {
            return; // not on Windows
        }
        let px = p.render(Badge::Minutes { rgb: [0x1c, 0x64, 0x85], minutes: 24 }).unwrap();
        let white = px.chunks(4).filter(|c| c[0] > 230 && c[1] > 230 && c[2] > 230 && c[3] == 255).count();
        assert!(white > 30, "expected visible digits, got {white} white pixels");
    }
}
