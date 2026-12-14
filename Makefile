.DEFAULT_GOAL := build
PREFIX ?= $(HOME)/.global
NODE ?= node
EL_URL ?= https://github.com/new-human-shell/yhwh-el.git
EL_SRC := $(CURDIR)/src/yhwh-el

.PHONY: deps build check install install-desktop uninstall
ifeq ($(strip $(YHWH_EL_SOURCE)),)
YHWH_EL_SOURCE := $(EL_SRC)
deps:
	@test -d "$(EL_SRC)/.git" || git clone "$(EL_URL)" "$(EL_SRC)"
	+$(MAKE) -C "$(EL_SRC)" deps
else
deps:
	+$(MAKE) -C "$(YHWH_EL_SOURCE)" deps
endif

build: deps
	YHWH_EL_SOURCE="$(YHWH_EL_SOURCE)" "$(NODE)" src/tools/gtk/build.cjs

check: build
	bin/yhwh-gtk --check-runtime
	YHWH_EL_SOURCE="$(YHWH_EL_SOURCE)" "$(NODE)" --test src/yhwh-gtk/test/*.test.cjs

install:
	@command -v "$(NODE)" >/dev/null || { echo 'Install Node.js to run YHWH GTK.' >&2; exit 1; }
	@PATH="$(PREFIX)/bin:$$PATH" command -v yhwh-el >/dev/null || { echo 'Install El with pip install yhwh-el first.' >&2; exit 1; }
	"$(NODE)" src/tools/gtk/cli.cjs --check-runtime
	"$(NODE)" src/tools/gtk/install-prefix.cjs install "$(DESTDIR)$(PREFIX)"

install-desktop:
	"$(NODE)" src/tools/gtk/install.cjs

uninstall:
	"$(NODE)" src/tools/gtk/install-prefix.cjs uninstall "$(DESTDIR)$(PREFIX)"


.PHONY: db
db: ; @cat -- README.md
