# Party Queue: developer commands. Run `make` to list them.
# Nothing here is needed to run the app itself: GitHub Pages serves the files as they are.

PYTHON ?= python3
POETRY ?= poetry
PY     := $(POETRY) run python
JOBS   ?= 8
PORT   ?= 8000

.DEFAULT_GOAL := help
.PHONY: help setup python-deps test test-quick test-one check format sw bump firebase bestiary serve rules clean distclean

help: ## list the commands
	@echo "Party Queue developer commands:"
	@grep -E '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*## "} {printf "  make %-11s %s\n", $$1, $$2}'
	@echo "Options: JOBS=8 (test workers), PORT=8000 (make serve), T=words (test-quick / test-one)"

# ------------------------------------------------------------------ setup
setup: python-deps tests/node_modules/.installed tools/node_modules/.installed ## install what the tests and tools need

# Python test tools (pyproject.toml / poetry.lock), in Poetry's virtual environment
python-deps:
	@command -v $(POETRY) >/dev/null || { echo "Poetry isn't installed: see https://python-poetry.org/docs/#installation"; exit 1; }
	@$(POETRY) install --quiet
	@# the tests use Google Chrome if it's installed, otherwise Playwright's Chromium
	@[ -x /usr/bin/google-chrome ] || [ -n "$$PQ_CHROME" ] || $(PY) -m playwright install chromium

tests/node_modules/.installed: tests/package.json
	cd tests && npm install --silent
	@touch $@

tools/node_modules/.installed: tools/package.json
	cd tools && npm install --silent
	@touch $@

# ------------------------------------------------------------------ tests
test: setup ## run every test, JOBS files at a time
	$(PY) -m pytest -n $(JOBS) -q

test-quick: setup ## the core test plus files matching T (e.g. make test-quick T=pf2e)
	$(PY) tests/run_all.py --quick $(T)

test-one: setup ## only test files matching T (e.g. make test-one T=daggerheart)
	@[ -n "$(T)" ] || { echo "Say which tests: make test-one T=daggerheart"; exit 1; }
	$(PY) -m pytest -q -k "$(T)"

check: setup ## everything to do before pushing: imports, formatting, sw.js, rules, tests
	node tools/fix-imports.js --check
	cd tools && npx prettier --check --log-level warn --ignore-path ../.prettierignore .. && echo "formatting: ok"
	node tools/update-sw.js --check
	$(PY) -m json.tool database.rules.json > /dev/null && echo "database.rules.json: valid JSON"
	$(PY) -m pytest -n $(JOBS) -q

# ------------------------------------------------------------------ code
format: tools/node_modules/.installed ## fix every file's imports and format all code with Prettier
	node tools/fix-imports.js
	cd tools && npx prettier --write --log-level warn --ignore-path ../.prettierignore ..

sw: ## update the offline file list in sw.js (after adding or removing files under js/)
	node tools/update-sw.js

bump: ## update sw.js and bump its version (after changing icons, firebase.js, manifest.json)
	node tools/update-sw.js --bump

firebase: tools/node_modules/.installed ## rebuild firebase.js from tools/firebase-entry.js, then bump
	cd tools && npx esbuild firebase-entry.js --bundle --minify --format=iife --legal-comments=none --outfile=../firebase.js
	node tools/update-sw.js --bump

# open game data the monster lists are built from (downloaded into tools/bestiary/.src, which git ignores)
BESTIARY_SRC := tools/bestiary/.src

bestiary: ## rebuild the monster lists (bestiary/) from the open game data: downloads it first
	@mkdir -p $(BESTIARY_SRC)
	@cd $(BESTIARY_SRC) && { [ -d 5e-database ] && git -C 5e-database pull -q --depth 1 || git clone -q --depth 1 https://github.com/5e-bits/5e-database; }
	@cd $(BESTIARY_SRC) && { [ -d daggerheart-srd ] && git -C daggerheart-srd pull -q --depth 1 || git clone -q --depth 1 https://github.com/seansbox/daggerheart-srd; }
	@cd $(BESTIARY_SRC) && { [ -d pf2e ] && git -C pf2e pull -q --depth 1 || { git clone -q --depth 1 --filter=blob:none --sparse https://github.com/foundryvtt/pf2e && git -C pf2e sparse-checkout set packs/pf2e/pathfinder-monster-core packs/pf2e/pathfinder-monster-core-2 packs/pf2e/pathfinder-npc-core; }; }
	node tools/bestiary/build.js $(BESTIARY_SRC)

# ------------------------------------------------------------------ running it
serve: ## run the app at http://localhost:PORT (uses your real Firebase project from config.js)
	@echo "Party Queue at http://localhost:$(PORT)  (Ctrl+C to stop)"
	@echo "This talks to your real Firebase project. Open it in two browser windows to play both sides."
	$(PYTHON) -m http.server $(PORT) --bind 127.0.0.1

rules: ## copy the security rules to the clipboard and say where to paste them
	@{ command -v wl-copy >/dev/null && wl-copy < database.rules.json; } || \
	 { command -v xclip >/dev/null && xclip -selection clipboard < database.rules.json; } || \
	 { command -v pbcopy >/dev/null && pbcopy < database.rules.json; } && echo "Copied database.rules.json to the clipboard." || \
	 echo "Copy the contents of database.rules.json."
	@echo "Paste it at: Firebase console > Realtime Database > Rules, then Publish."
	@echo "https://console.firebase.google.com/project/$$(sed -n 's/.*projectId: *"\([^"]*\)".*/\1/p' config.js)/database"

# ------------------------------------------------------------------ cleaning
clean: ## remove test logs and caches
	rm -rf tests/logs .pytest_cache tests/__pycache__

distclean: clean ## also remove everything make setup installed (Poetry environment, node_modules)
	-$(POETRY) env remove --all
	rm -rf tests/node_modules tools/node_modules
