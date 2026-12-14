PLUGIN_ID     := com.narlei.muse.avatar.ulanziPlugin
INSTALL_BASE  := $(HOME)/Library/Application Support/Ulanzi/UlanziDeck/Plugins
INSTALL_DIR   := $(INSTALL_BASE)/$(PLUGIN_ID)
DATA_DIR      := $(HOME)/.muse-avatar-ulanzi
DIST_DIR      := dist
ZIP           := $(DIST_DIR)/$(PLUGIN_ID).zip
APP_NAME      := Ulanzi Studio
APP_PROC      := /Applications/$(APP_NAME).app/

.PHONY: help deps login dev install uninstall restart logs package clean bump_major bump_minor bump_patch

help:
	@echo "make deps       - npm install inside the plugin folder"
	@echo "make login      - open Chrome to log in to Muse (once)"
	@echo "make dev        - capture without Ulanzi Studio, logging every avatar state"
	@echo "make install    - symlink the plugin into Ulanzi Studio and restart it"
	@echo "make uninstall  - remove the symlink and restart Ulanzi Studio"
	@echo "make logs       - follow the plugin log"
	@echo "make package    - build $(ZIP)"
	@echo "make bump_patch - bump the version (bump_minor / bump_major too)"

deps:
	@cd $(PLUGIN_ID) && npm install --omit=dev --no-audit --no-fund

login: deps
	@cd $(PLUGIN_ID) && node plugin/dev.js --login

dev: deps
	@cd $(PLUGIN_ID) && node plugin/dev.js $(ARGS)

install: deps
	@echo "→ Installing $(PLUGIN_ID) to $(INSTALL_DIR)..."
	@mkdir -p "$(INSTALL_BASE)"
	@rm -rf "$(INSTALL_DIR)"
	@ln -s "$(CURDIR)/$(PLUGIN_ID)" "$(INSTALL_DIR)"
	@$(MAKE) restart

uninstall:
	@rm -rf "$(INSTALL_DIR)"
	@$(MAKE) restart

restart:
	@echo "→ Restarting $(APP_NAME)..."
	@osascript -e 'tell application "$(APP_NAME)" to quit' >/dev/null 2>&1 || true
	@for i in 1 2 3 4 5; do \
		pgrep -f "$(APP_PROC)" >/dev/null 2>&1 || break; \
		sleep 1; \
	done
	@pkill -f "$(APP_PROC)" >/dev/null 2>&1 || true
	@sleep 1
	@open -a "$(APP_NAME)" || echo "⚠️ Could not open $(APP_NAME). Please start it manually."

logs:
	@touch "$(DATA_DIR)/muse-avatar.log" && tail -f "$(DATA_DIR)/muse-avatar.log"

package: clean deps
	@mkdir -p $(DIST_DIR)
	@zip -qr "$(ZIP)" "$(PLUGIN_ID)" -x "*.DS_Store"
	@echo "✅ $(ZIP) created."

clean:
	@rm -rf $(DIST_DIR)

# The release workflow publishes a GitHub Release whenever manifest.json's Version changes on main.
bump_major bump_minor bump_patch:
	@TYPE=$$(echo $@ | sed s/bump_//); \
	cd $(PLUGIN_ID) && npm version $$TYPE --no-git-tag-version --silent >/dev/null; \
	node -e "\
		const fs = require('fs'); \
		const m = JSON.parse(fs.readFileSync('manifest.json')); \
		m.Version = require('./package.json').version; \
		fs.writeFileSync('manifest.json', JSON.stringify(m, null, 2) + '\n'); \
		console.log('Version ' + m.Version); \
	"
