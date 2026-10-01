# Demo fixture (infra/demo.sh)

A fictional shop, served by the `fixture-site` container of `infra/compose.e2e.yml` as `demo.test`.
Nothing here belongs to a real company, and the egress proxy lets the browser reach this name only.

- A chat widget built the way a vendor documents its embed (script host, global, container ids):
  enough for the scanner to detect it. The agent introduces herself by name and the first message does
  not say it is an AI, so the scan produces one finding with the name masked.
- Two images drawn by `make_images.py` and marked as AI-generated in their XMP metadata
  (`Iptc4xmpExt:DigitalSourceType = trainedAlgorithmicMedia`): the page's campaign visual and the
  widget's avatar. The scan masks images in the evidence screenshot; reading their provenance
  mark is roadmap work, not a current capability.
