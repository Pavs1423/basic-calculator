# Basic Calculator

## Overview
Simple web-based calculator built with HTML, CSS, and JavaScript. Supports +, -, ×, ÷ with correct operator precedence (BODMAS), decimal numbers, parentheses, percent, square-root, backspace, memory functions, keyboard input, and error handling.

## Files
- index.html
- style.css
- script.js

## How to run
Open `index.html` in your browser (double click or serve via local server).

## Keyboard Shortcuts
- 0-9 : digits
- . : decimal
- + - * / : operators
- Enter : equals
- Backspace : delete last
- Esc : clear
- % : percent
- ( and ) : parentheses
- s : square root (shortcut)

## Notes
- Evaluator uses a tokenization + shunting-yard algorithm to respect operator precedence.
- Division by zero and invalid expressions are handled.
- Memory functions: MC, MR, M+, M-.

## Deployment
Push the repo to GitHub and enable GitHub Pages on the `main` branch (or set `/docs` folder). The site will be available under `https://<Pavs1423>.github.io/<repo>`.

