{
  description = "X-Control — reach and control your phones and computers over KDE Connect";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    flake-utils.url = "github:numtide/flake-utils";
    x-app.url = "github:x-tech-laboratories/X-App";
  };

  outputs = { self, nixpkgs, flake-utils, x-app }:
    let
      app = import ./app.nix;
    in
    flake-utils.lib.eachSystem [ "x86_64-linux" "aarch64-linux" ] (system:
      let
        pkgs = import nixpkgs { inherit system; };
      in
      {
        packages.default = x-app.lib.package pkgs app;
        packages.desktop = x-app.lib.desktop_package pkgs app;

        devShells.default = x-app.lib.shell pkgs app;
        devShells.android = x-app.lib.android_shell nixpkgs system;
        # The Android shell plus an emulator: `x-control-emulator` starts it, `x-control-emulator-install` builds and runs the app on it.
        devShells.android-emulator = x-app.lib.android_emulator_shell nixpkgs system app;
      }
    ) // {
      # X-App's services.x-control, with X-Control's own options for KDE Connect, Home Assistant and System Bridge.
      nixosModules.default = {
        imports = [ (x-app.lib.module self app) ./module.nix ];
      };
    };
}
