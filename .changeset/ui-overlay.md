---
"effect-scan": minor
---

Canvas overlay: `start({ ui: true })` outlines a component's DOM nodes each time one of its effects runs, labelled `Component · effect #n · changed deps` and coloured by the worst finding for that effect. `createEngine({ onEffect })` gets each effect event with its fiber.
