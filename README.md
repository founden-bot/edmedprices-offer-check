# edmedprices-offer-check
Presses every offer button on edmedprices.com as a reader in the US and checks it leaves through the seller's paying link or opens the pop-up of paying sellers. Partner requests are blocked, so no partner ever gets a click.

## Pages it checks

- [Sildenafil (generic Viagra) prices](https://edmedprices.com/prices/sildenafil)
- [Home: ED medication prices compared](https://edmedprices.com/)
- [HealthyMale prices](https://edmedprices.com/providers/healthymale)
- [Pill Pals prices](https://edmedprices.com/providers/pill-pals)
- [Cost Plus Drugs prices](https://edmedprices.com/providers/cost-plus-drugs)

Other pages can be named with `PAGES=/prices/viagra,/compare/viagra-vs-cialis` (comma separated paths).

## Run

Dispatch the `check` workflow; it writes its result to `runs/latest.txt`.
