# StreetCode NYC · New York, in motion

## Three directions considered

1. **The city dispatch room** — a dark control console dominated by alerts, graphs and operational numbers. Rejected: it could become any transport dashboard, and puts the passenger behind the machinery.
2. **The platform companion** — a large personal departure board with commute cards and a map drawer. Rejected: useful but visually interchangeable with established transit apps, without a strong reason to explore the wider region.
3. **The New York rail table — selected.** A physical cartographic miniature: limestone land and buildings, blue-green water, a brass-edged base, silver trains and actual station coordinates. The subway, Long Island Rail Road and Metro-North are three ways into the same city. The material model and railroad expansion belong to this project and its New York audience.

## Signature moment

Switch from the city table to **Meet your train**. The camera settles into a detailed three-car train study on rails beside a tiled platform, with the miniature New York skyline behind it. The subway, LIRR and Metro-North each have their own original, fleet-inspired model. Models are explicitly demonstrations, not claimed live equipment assignments.

## Design system

- Barlow Condensed for display type: station-sign proportions and compact, confident headlines.
- IBM Plex Sans for rider instructions and destinations; IBM Plex Mono for timestamps and restrained labels. Fonts are bundled locally.
- Ink green, warm limestone, pale sage, brass and the networks' distinct route colors. No purple gradients, decorative glow or fake social proof.
- A real WebGL scene with geometric detail, cast shadows and physically lit materials. Station lists and departure boards work independently of 3D.
- Camera transitions have damping and settle into position. Reduced-motion preferences stop decorative movement. Rendering stops when the page or scene is out of view.

## Truth in the interface

Official MTA predictions are fetched through server endpoints. Vehicle markers use recent reported railroad coordinates; stale positions are removed. Underground subway markers are stations, not pretend GPS positions. Approximate buildings and the central-NYC extent are explained. The existing full subway planner and saved commutes remain available; combined subway/railroad itineraries and railroad push alerts are not claimed.

## Review record

The visual review log is recorded in `VISUAL_REVIEW.md`, including screenshots, corrections and remaining device limitations.
