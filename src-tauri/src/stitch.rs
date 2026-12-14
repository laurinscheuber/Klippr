use image::RgbaImage;

/// Maximum stitched physical pixel height (~12,000 logical px on 2x Retina) to bound memory usage.
pub const MAX_STITCHED_HEIGHT: u32 = 24_000;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum StitchOutcome {
    /// No meaningful downward scroll detected yet.
    Unchanged,
    /// Newly revealed content stitched cleanly.
    Stitched { total_height: u32, frames: u32 },
    /// Overlap match confidence too low (scrolled too fast or switched windows).
    TooFast,
    /// Reached maximum safe canvas height.
    MaxHeightReached { total_height: u32, frames: u32 },
}

/// Real-time vertical screenshot stitcher with automatic sticky header/footer detection,
/// right-edge scrollbar exclusion, and variance-aware coarse-to-fine overlap alignment.
pub struct ScrollStitcher {
    width: u32,
    frame_height: u32,
    scale_factor: f64,
    max_height: u32,
    body_pixels: Vec<u8>,
    body_height: u32,
    bottom_footer_rows: u32,
    footer_locked: bool,
    last_footer: Vec<u8>,
    last_frame: RgbaImage,
    frames_stitched: u32,
}

impl ScrollStitcher {
    pub fn new(first_frame: RgbaImage, scale_factor: f64) -> Self {
        let width = first_frame.width();
        let frame_height = first_frame.height();
        let body_pixels = first_frame.as_raw().clone();

        Self {
            width,
            frame_height,
            scale_factor: scale_factor.max(1.0),
            max_height: MAX_STITCHED_HEIGHT,
            body_pixels,
            body_height: frame_height,
            bottom_footer_rows: 0,
            footer_locked: false,
            last_footer: Vec::new(),
            last_frame: first_frame,
            frames_stitched: 1,
        }
    }

    pub fn width(&self) -> u32 {
        self.width
    }

    pub fn total_height(&self) -> u32 {
        self.body_height + self.bottom_footer_rows
    }

    pub fn push_frame(&mut self, next: RgbaImage) -> StitchOutcome {
        if next.width() != self.width || next.height() != self.frame_height {
            return StitchOutcome::TooFast;
        }
        if self.total_height() >= self.max_height {
            return StitchOutcome::MaxHeightReached {
                total_height: self.total_height(),
                frames: self.frames_stitched,
            };
        }

        let w = self.width;
        let h = self.frame_height;
        if w < 16 || h < 48 {
            return StitchOutcome::Unchanged;
        }

        // Exclude rightmost scrollbar column during matching so moving scrollbar thumbs don't break alignment.
        let scrollbar_margin = (22.0 * self.scale_factor).round() as u32;
        let compare_w = w.saturating_sub(scrollbar_margin).max(w / 2);

        let prev_raw = self.last_frame.as_raw();
        let next_raw = next.as_raw();

        // 1. Detect sticky top header and sticky bottom footer rows (identical across frames).
        let max_static = (h * 2) / 5;
        let mut top_static = 0u32;
        while top_static < h && row_mad(prev_raw, next_raw, w, top_static, top_static, compare_w, 4) < 2.2
        {
            top_static += 1;
        }

        if top_static >= h.saturating_sub(8) {
            return StitchOutcome::Unchanged;
        }
        let clamped_top = top_static.min(max_static);

        let mut bottom_static = 0u32;
        while bottom_static < max_static {
            let y = h - 1 - bottom_static;
            if y <= clamped_top + 24 {
                break;
            }
            if row_mad(prev_raw, next_raw, w, y, y, compare_w, 4) < 2.2 {
                bottom_static += 1;
            } else {
                break;
            }
        }

        // Once we lock a bottom sticky footer on the first real scroll, keep consistent geometry.
        let effective_bottom_static = if self.footer_locked {
            self.bottom_footer_rows
        } else {
            bottom_static
        };

        let content_top = clamped_top;
        let content_bottom = h.saturating_sub(effective_bottom_static);
        let content_h = content_bottom.saturating_sub(content_top);
        if content_h < 40 {
            return StitchOutcome::Unchanged;
        }

        // 2. Select a textured template strip near the bottom of `last_frame`'s scrollable band.
        let strip_h = (content_h / 4).clamp(24, 96).min(content_h / 2);
        let tpl_y = pick_textured_template_y(
            prev_raw,
            w,
            compare_w,
            content_top,
            content_bottom,
            strip_h,
        );

        let min_dy = 4u32;
        let max_dy = tpl_y
            .saturating_sub(content_top)
            .min((content_h * 85) / 100);
        if max_dy < min_dy {
            return StitchOutcome::Unchanged;
        }

        // 3. Coarse-to-fine search for downward scroll offset `dy`:
        // row `tpl_y + r` in `last_frame` moves UP to row `(tpl_y - dy) + r` in `next`.
        let mut candidates: Vec<(f32, u32)> = Vec::with_capacity(64);
        let mut dy = min_dy;
        while dy <= max_dy {
            let mad = strip_mad(prev_raw, next_raw, w, tpl_y, tpl_y - dy, strip_h, compare_w, 6, 3);
            candidates.push((mad, dy));
            dy += 3;
        }
        if candidates.is_empty() {
            return StitchOutcome::Unchanged;
        }
        candidates.sort_by(|a, b| a.0.total_cmp(&b.0));

        // Refine top 5 coarse candidates at 1px vertical precision.
        let mut best_mad = f32::MAX;
        let mut best_dy = 0u32;
        for &(_, cand_dy) in candidates.iter().take(5) {
            let lo = cand_dy.saturating_sub(3).max(min_dy);
            let hi = (cand_dy + 3).min(max_dy);
            for test_dy in lo..=hi {
                let mad = strip_mad(
                    prev_raw,
                    next_raw,
                    w,
                    tpl_y,
                    tpl_y - test_dy,
                    strip_h,
                    compare_w,
                    2,
                    2,
                );
                if mad < best_mad {
                    best_mad = mad;
                    best_dy = test_dy;
                }
            }
        }

        // Guard against false matches on blinking cursors or static micro-animations.
        let mad_zero = strip_mad(prev_raw, next_raw, w, tpl_y, tpl_y, strip_h, compare_w, 2, 2);
        if mad_zero <= 1.8 && best_mad >= mad_zero * 0.85 {
            return StitchOutcome::Unchanged;
        }

        // Reject low-confidence matches (user scrolled past overlap or switched windows).
        if best_dy < min_dy || best_mad > 14.0 {
            return StitchOutcome::TooFast;
        }

        // 4. Commit sticky bottom footer split on the very first successful scroll.
        let row_bytes = (w as usize) * 4;
        if !self.footer_locked {
            self.footer_locked = true;
            if effective_bottom_static > 0 && self.body_height > effective_bottom_static {
                self.bottom_footer_rows = effective_bottom_static;
                self.body_height -= effective_bottom_static;
                self.body_pixels.truncate(self.body_height as usize * row_bytes);
            }
        }

        // Keep latest sticky footer bytes so `finalize()` attaches it once at the bottom.
        if self.bottom_footer_rows > 0 {
            let footer_start = (h - self.bottom_footer_rows) as usize * row_bytes;
            self.last_footer.clear();
            self.last_footer.extend_from_slice(&next_raw[footer_start..]);
        }

        // 5. Append newly revealed `best_dy` rows from `next[content_bottom - best_dy .. content_bottom]`.
        let remaining_cap = self
            .max_height
            .saturating_sub(self.body_height + self.bottom_footer_rows);
        let append_rows = best_dy.min(remaining_cap);
        if append_rows == 0 {
            return StitchOutcome::MaxHeightReached {
                total_height: self.total_height(),
                frames: self.frames_stitched,
            };
        }

        let src_start_row = content_bottom - best_dy;
        let src_start_byte = src_start_row as usize * row_bytes;
        let src_end_byte = (src_start_row + append_rows) as usize * row_bytes;
        self.body_pixels
            .extend_from_slice(&next_raw[src_start_byte..src_end_byte]);
        self.body_height += append_rows;
        self.last_frame = next;
        self.frames_stitched += 1;

        let total = self.total_height();
        if total >= self.max_height {
            StitchOutcome::MaxHeightReached {
                total_height: total,
                frames: self.frames_stitched,
            }
        } else {
            StitchOutcome::Stitched {
                total_height: total,
                frames: self.frames_stitched,
            }
        }
    }

    pub fn finalize(mut self) -> Result<RgbaImage, String> {
        if self.bottom_footer_rows > 0 && !self.last_footer.is_empty() {
            self.body_pixels.extend_from_slice(&self.last_footer);
        }
        let total_h = self.total_height();
        RgbaImage::from_raw(self.width, total_h, self.body_pixels)
            .ok_or_else(|| "Failed to assemble final stitched scrolling image.".to_string())
    }
}

fn row_mad(
    a: &[u8],
    b: &[u8],
    width: u32,
    y_a: u32,
    y_b: u32,
    compare_w: u32,
    step_x: u32,
) -> f32 {
    let row_a = (y_a as usize) * (width as usize) * 4;
    let row_b = (y_b as usize) * (width as usize) * 4;
    let mut sum: u32 = 0;
    let mut count: u32 = 0;

    let mut x = 0u32;
    while x < compare_w {
        let off = (x as usize) * 4;
        let ia = row_a + off;
        let ib = row_b + off;
        sum += a[ia].abs_diff(b[ib]) as u32;
        sum += a[ia + 1].abs_diff(b[ib + 1]) as u32;
        sum += a[ia + 2].abs_diff(b[ib + 2]) as u32;
        count += 3;
        x += step_x;
    }

    if count == 0 {
        0.0
    } else {
        sum as f32 / count as f32
    }
}

#[allow(clippy::too_many_arguments)]
fn strip_mad(
    a: &[u8],
    b: &[u8],
    width: u32,
    y_a: u32,
    y_b: u32,
    strip_h: u32,
    compare_w: u32,
    step_x: u32,
    step_y: u32,
) -> f32 {
    let mut sum = 0.0f32;
    let mut rows = 0u32;
    let mut r = 0u32;
    while r < strip_h {
        sum += row_mad(a, b, width, y_a + r, y_b + r, compare_w, step_x);
        rows += 1;
        r += step_y;
    }
    if rows == 0 {
        f32::MAX
    } else {
        sum / rows as f32
    }
}

/// Finds the lowest strip inside `[content_top .. content_bottom]` that contains enough
/// visual texture to anchor alignment reliably (avoiding uniform whitespace bands).
fn pick_textured_template_y(
    raw: &[u8],
    width: u32,
    compare_w: u32,
    content_top: u32,
    content_bottom: u32,
    strip_h: u32,
) -> u32 {
    let default_y = content_bottom.saturating_sub(strip_h);
    let min_y = content_top + (content_bottom.saturating_sub(content_top)) / 4;
    let mut best_y = default_y;
    let mut best_var = 0.0f32;

    let step = (strip_h / 2).max(12);
    let mut y = default_y;
    loop {
        let var = strip_variance(raw, width, compare_w, y, strip_h);
        if var >= 14.0 {
            return y;
        }
        if var > best_var {
            best_var = var;
            best_y = y;
        }
        if y <= min_y || y < step {
            break;
        }
        y = y.saturating_sub(step).max(min_y);
        if y == min_y {
            let v = strip_variance(raw, width, compare_w, y, strip_h);
            if v > best_var {
                best_y = y;
            }
            break;
        }
    }

    best_y
}

fn strip_variance(raw: &[u8], width: u32, compare_w: u32, y_start: u32, strip_h: u32) -> f32 {
    let mut sum = 0.0f64;
    let mut sum_sq = 0.0f64;
    let mut count = 0u32;

    let mut r = 0u32;
    while r < strip_h {
        let row = ((y_start + r) as usize) * (width as usize) * 4;
        let mut x = 0u32;
        while x < compare_w {
            let idx = row + (x as usize) * 4;
            let lum = 0.299 * raw[idx] as f64
                + 0.587 * raw[idx + 1] as f64
                + 0.114 * raw[idx + 2] as f64;
            sum += lum;
            sum_sq += lum * lum;
            count += 1;
            x += 8;
        }
        r += 4;
    }

    if count < 2 {
        return 0.0;
    }
    let mean = sum / count as f64;
    let variance = (sum_sq / count as f64) - (mean * mean);
    variance.max(0.0).sqrt() as f32
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::Rgba;

    /// Builds a synthetic scrolling document viewport with a fixed top header,
    /// rich unique scrolling content rows, a fixed bottom footer, and a moving right scrollbar.
    fn render_viewport(
        width: u32,
        view_h: u32,
        header_h: u32,
        footer_h: u32,
        scroll_y: u32,
    ) -> RgbaImage {
        let mut img = RgbaImage::new(width, view_h);
        for y in 0..view_h {
            for x in 0..width {
                let px = if y < header_h {
                    // Sticky top header
                    Rgba([28, 34, 48, 255])
                } else if y >= view_h - footer_h {
                    // Sticky bottom footer
                    Rgba([20, 24, 34, 255])
                } else if x >= width - 12 {
                    // Moving scrollbar thumb on right edge
                    let thumb_y = header_h + (scroll_y / 3) % (view_h - header_h - footer_h - 30);
                    if y >= thumb_y && y < thumb_y + 30 {
                        Rgba([140, 150, 170, 255])
                    } else {
                        Rgba([35, 38, 46, 255])
                    }
                } else {
                    // Unique textured scrolling content indexed by doc_y
                    let doc_y = (y - header_h) + scroll_y;
                    let r = ((doc_y.wrapping_mul(37) ^ x.wrapping_mul(13)) & 0xff) as u8;
                    let g = ((doc_y.wrapping_mul(73) ^ (x.wrapping_mul(29) + 17)) & 0xff) as u8;
                    let b = ((doc_y.wrapping_mul(19) + x.wrapping_mul(7)) & 0xff) as u8;
                    Rgba([r, g, b, 255])
                };
                img.put_pixel(x, y, px);
            }
        }
        img
    }

    #[test]
    fn stitches_scrolling_document_with_sticky_header_footer_and_scrollbar() {
        let width = 320;
        let view_h = 260;
        let header_h = 32;
        let footer_h = 24;

        let f0 = render_viewport(width, view_h, header_h, footer_h, 0);
        let f1 = render_viewport(width, view_h, header_h, footer_h, 70);
        let f2 = render_viewport(width, view_h, header_h, footer_h, 155);

        let mut stitcher = ScrollStitcher::new(f0.clone(), 1.0);
        assert_eq!(stitcher.push_frame(f0), StitchOutcome::Unchanged);

        assert_eq!(
            stitcher.push_frame(f1),
            StitchOutcome::Stitched {
                total_height: view_h + 70,
                frames: 2
            }
        );

        assert_eq!(
            stitcher.push_frame(f2),
            StitchOutcome::Stitched {
                total_height: view_h + 155,
                frames: 3
            }
        );

        let final_img = stitcher.finalize().expect("finalize succeeds");
        assert_eq!(final_img.width(), width);
        assert_eq!(final_img.height(), view_h + 155);

        // Top sticky header intact once at top
        assert_eq!(*final_img.get_pixel(50, 10), Rgba([28, 34, 48, 255]));
        // Bottom sticky footer intact once at bottom
        assert_eq!(
            *final_img.get_pixel(50, final_img.height() - 10),
            Rgba([20, 24, 34, 255])
        );
        // Middle stitched content row matches exact document row (no duplicate headers/footers)
        let check_doc_y = 220u32;
        let y_in_final = header_h + check_doc_y;
        let x = 80u32;
        let expected = Rgba([
            ((check_doc_y.wrapping_mul(37) ^ x.wrapping_mul(13)) & 0xff) as u8,
            ((check_doc_y.wrapping_mul(73) ^ (x.wrapping_mul(29) + 17)) & 0xff) as u8,
            ((check_doc_y.wrapping_mul(19) + x.wrapping_mul(7)) & 0xff) as u8,
            255,
        ]);
        assert_eq!(*final_img.get_pixel(x, y_in_final), expected);
    }
}
