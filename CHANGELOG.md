# Changelog

## [1.10.0] - 2026-12-24

- Side panel: redesigned search bar in zureq.io style with `/` keyboard shortcut, SVG icons, compact filter pills, collapsible advanced filters, and a results summary bar.
- Search: show savings badges (`-amount currency (-percent%)`) on results cheaper than the current store page.
- Auto-compare: added Empik, Morele, RTV Euro AGD, MediaMarkt and Decathlon.

## [1.9.2] - 2026-12-07

- Search: show clickable, country-matched sample queries in the empty state before you have search history.

## [1.9.1] - 2026-11-28

- Search, List and auto-compare leave out results that have no picture.
- A product the shop reports as “no product with sku” is removed from the results and left out of later searches for 7 days.
- Watched searches compare prices against the same results the panel shows.

## [1.9.0] - 2026-11-18

- Search: “InPost Pay only” filter, and an InPost Pay badge on products that support it.
- When a shop answers a checkout request with the product page instead of a cart, the panel says so.
- List: a checkout link stays on screen when you pick results for other items.
- Store listings: 12,000+ shops.

## [1.8.0] - 2026-11-04

- A welcome page opens on first install: connect with ZUREQ, open the side panel, and search from the context menu.
- The side panel asks once in a while for a store rating after a few successful searches (local counters only, never sent anywhere).
- Options: “Recommend ZUREQ Shopper” card to copy or share the store link and rate the extension.

## [1.7.1] - 2026-11-03

- Options: more space between the logo and the ZUREQ account card.

## [1.7.0] - 2026-11-02

- Add “Connect with ZUREQ” sign-in with local-only tokens; API keys remain available as a fallback.

## [1.6.0] - 2026-11-02

- A failed search no longer leaves the previous search's results on screen.
- Product watches are checked with get_product (1 credit) instead of a search (up to 3).
- Watch supports optional target prices with alerts when an item reaches the target.
- Watch product checks use live stock, alert when items return, and identify products no longer listed by the shop.
- Watch cards show recent price history and the lowest price in 30 days.

## [1.5.0] - 2026-10-31

- Removed: the Compare tab and the “Compare markets” context-menu entry. Market comparisons often matched different products in each country; Search in your own country is more reliable.

## [1.4.1] - 2026-10-30

- Firefox version: ZUREQ Shopper opens in the Firefox sidebar.
- Prepared for Microsoft Edge Add-ons (same package as Chrome).

## [1.4.0] - 2026-10-30

- The session credit counter charges 1 credit for an empty search and 2 for a comparison with no offers, matching Zureq's billing.
- Store listing: 9,600+ shops and a link to the ZUREQ featured integration.
- Details refreshes the product's price from the shop, so the card, sorting, List totals and Watch use the current price.
- Shop timeouts, timed-out comparisons and Zureq 503 errors are retried once, as the Zureq docs recommend.
- An optional anonymous Google Form survey opens in the browser after uninstalling.

## [1.3.4] - 2026-10-17

- New ZUREQ logo: the wave mark on ink, matching the current zureq.io branding
  (no more lime).
- Store screenshots and promo tiles re-rendered with the new logo.

## [1.3.3] - 2026-10-17

- List: Checkout link waits for product details, so products that need a size/
  colour can't be sent without one, and the message stays visible.
- List: changing a variant with the keyboard keeps focus on the picker.
- Searches that Zureq reports as temporarily unavailable are retried once.
- Watch "this search" uses the currency most results are in for its baseline.

## [1.3.2] - 2026-10-17

- List: products that come in sizes/colours now show a Variant picker, and
  checkout links use the chosen variant.
- Watch uses the last search you ran, not unsent form edits.
- Options "Test connection" no longer saves an untested key.
- "Visit shop" appears right after the first checkout link; Max price 0 is
  rejected before searching.
- Compare market chips work with the keyboard, long recent searches are
  truncated, and the header fits at 320px.

## [1.3.1] - 2026-10-17

- Added loading feedback with busy buttons and spinners for Search, Compare,
  Details, Checkout, List, and Watch; Search and Compare also show skeleton
  results while loading.
- Applied ZUREQ branding across the extension, including the logo, color
  palette, regenerated icons, and branded Options page.

## [1.3.0] - 2026-10-17

- Fixed EU searches to use the region filter; improved variant labels, readable
  API errors, and market names and counts.
- Added shop-aware checkout support checks, unsupported-shop messaging,
  shop-specific line limits, and split cart links; product details now show
  stock and freshness.
- Removed Assistant, replaced Build with List, removed optimizer and sharing
  features, and moved Usage into a header badge alongside the four core tabs.
- Added image placeholders and polished product cards; shop-page searches now
  use the market matching the supported shop domain.

## [1.2.2] - 2026-09-19

- Reworded the store summary and description to drop the retailer name list (Chrome Web Store keyword policy).

## [1.2.1] - 2026-09-19

- Refreshed the store summary and listing screenshots for the 1.2 feature set.

## [1.2.0] - 2026-09-23

- Declared expected input/output languages for the on-device Assistant model.

- Added a multi-item cart optimizer that reduces estimated shipments across
  selected build parts.
- Added generic product-page extraction for Ceneo, eBay, x-kom, and
  MediaExpert alongside Allegro and Amazon.
- Added an optional cached inline “Cheaper on Zureq” badge on supported shop
  pages.
- Added sharing and Markdown export/import for Build plans.

## [1.1.1] - 2026-09-21

- Renamed the extension to ZUREQ Shopper.

## [1.1.0] - 2026-09-20

- Added a local watchlist with scheduled price-drop checks and notifications.
- Added Watch actions on Search and Assistant results, a Watch tab with manual
  checks, and a check-interval setting (6h/12h/24h/weekly).

## [1.0.0] - 2026-09-19

- Added product search, market comparison, usage tracking, Options, and
  context-menu actions through the Zureq MCP API.
- Added the Build planner for multi-part shopping lists with grouped checkout
  links.
- Added the Assistant for shopping questions, comparisons, usage, and build
  handoffs.
- Added the Allegro.pl and Amazon shop-page button for network price searches.
- Added a zero-build Manifest V3 Chrome extension with local history and
  persisted build state.
