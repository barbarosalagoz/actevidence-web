//! Upload checks for a report PDF, and the best-effort search for its public ID in the text. The search
//! only warns: text in a PDF can be split, encoded or drawn as outlines, so a miss proves nothing.

use std::io::Read;

use flate2::read::ZlibDecoder;

/// Refusals for an uploaded file that is not plausibly a whole PDF.
#[derive(Debug, PartialEq, Eq)]
pub enum PdfProblem {
    Empty,
    TooLarge,
    NotPdf,
    NoEndOfFile,
}

/// The file starts with the PDF header and ends (within its last 1 KB) with the end-of-file marker.
pub fn check(pdf: &[u8], max_bytes: usize) -> Result<(), PdfProblem> {
    if pdf.is_empty() {
        return Err(PdfProblem::Empty);
    }
    if pdf.len() > max_bytes {
        return Err(PdfProblem::TooLarge);
    }
    if !pdf.starts_with(b"%PDF-") {
        return Err(PdfProblem::NotPdf);
    }
    let tail = &pdf[pdf.len().saturating_sub(1024)..];
    if !tail.windows(5).any(|w| w == b"%%EOF") {
        return Err(PdfProblem::NoEndOfFile);
    }
    Ok(())
}

/// Per stream and in total, what inflating may produce (guards against decompression bombs).
const MAX_STREAM_BYTES: u64 = 8 * 1024 * 1024;
const MAX_TOTAL_BYTES: u64 = 64 * 1024 * 1024;

/// Inflates a zlib stream, stopping at `limit` bytes of output; undecodable input gives what was read.
fn inflate_limited(data: &[u8], limit: u64) -> Vec<u8> {
    let mut out = Vec::new();
    let _ = ZlibDecoder::new(data).take(limit).read_to_end(&mut out);
    out
}

fn contains(haystack: &[u8], needle: &[u8]) -> bool {
    !needle.is_empty() && haystack.windows(needle.len()).any(|w| w == needle)
}

/// Whether `id` appears in the file as written, or in any zlib (FlateDecode) stream once inflated.
pub fn mentions_id(pdf: &[u8], id: &str) -> bool {
    let id = id.as_bytes();
    if contains(pdf, id) {
        return true;
    }
    let mut budget = MAX_TOTAL_BYTES;
    let mut rest = pdf;
    while let Some(start) = rest.windows(6).position(|w| w == b"stream") {
        let mut body = &rest[start + 6..];
        body = body
            .strip_prefix(b"\r\n")
            .or_else(|| body.strip_prefix(b"\n"))
            .unwrap_or(body);
        let Some(end) = body.windows(9).position(|w| w == b"endstream") else {
            break;
        };
        let out = inflate_limited(&body[..end], MAX_STREAM_BYTES.min(budget));
        budget = budget.saturating_sub(out.len() as u64);
        if contains(&out, id) {
            return true;
        }
        if budget == 0 {
            break;
        }
        rest = &body[end + 9..];
    }
    false
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]
    use std::io::Write;

    use super::*;

    #[test]
    fn checks_header_trailer_and_size() {
        assert_eq!(check(b"", 100), Err(PdfProblem::Empty));
        assert_eq!(check(b"%PDF-1.7\n%%EOF", 5), Err(PdfProblem::TooLarge));
        assert_eq!(check(b"GIF89a%%EOF", 100), Err(PdfProblem::NotPdf));
        assert_eq!(
            check(b"%PDF-1.7\nno trailer", 100),
            Err(PdfProblem::NoEndOfFile)
        );
        assert_eq!(check(b"%PDF-1.7\n%%EOF\n", 100), Ok(()));
        let mut long = b"%PDF-1.7\n%%EOF\n".to_vec();
        long.extend(vec![b' '; 2000]);
        assert_eq!(
            check(&long, 10_000),
            Err(PdfProblem::NoEndOfFile),
            "the marker must be near the end"
        );
    }

    #[test]
    fn finds_the_id_in_plain_and_compressed_text() {
        assert!(mentions_id(
            b"%PDF-1.7 (Report ID: 7k2m9x4p0q01) Tj",
            "7k2m9x4p0q01"
        ));
        let mut z = flate2::write::ZlibEncoder::new(Vec::new(), flate2::Compression::default());
        z.write_all(b"BT (7k2m9x4p0q01) Tj ET").unwrap();
        let pdf = [
            b"%PDF-1.7\n<< /Filter /FlateDecode >>\nstream\r\n".as_slice(),
            &z.finish().unwrap(),
            b"\r\nendstream\n%%EOF",
        ]
        .concat();
        assert!(!contains(&pdf, b"7k2m9x4p0q01"));
        assert!(mentions_id(&pdf, "7k2m9x4p0q01"));
        assert!(!mentions_id(&pdf, "0000000000zz"));
        // Garbage in a stream is not an error.
        assert!(!mentions_id(
            b"%PDF-1.7\nstream\nnot zlib at all\nendstream\n%%EOF",
            "7k2m9x4p0q01"
        ));
    }

    #[test]
    fn a_decompression_bomb_is_cut_short() {
        let mut z = flate2::write::ZlibEncoder::new(Vec::new(), flate2::Compression::best());
        z.write_all(&vec![0u8; 40 * 1024 * 1024]).unwrap();
        let bomb = z.finish().unwrap();
        let pdf = [
            b"%PDF-1.7\nstream\n".as_slice(),
            &bomb,
            b"\nendstream\n%%EOF",
        ]
        .concat();
        assert!(pdf.len() < 200 * 1024);
        assert!(!mentions_id(&pdf, "7k2m9x4p0q01"));
        // Inflating stops at the cap: 40 MB of zeros yields exactly the per-stream limit.
        assert_eq!(
            inflate_limited(&bomb, MAX_STREAM_BYTES).len() as u64,
            MAX_STREAM_BYTES
        );
    }
}
