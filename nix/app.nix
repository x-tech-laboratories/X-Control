# X-Control as X-App's Nix lib builds it; the flake and shell.nix both read it.
{
  name = "x-control";
  display_name = "X-Control";
  env_prefix = "X_CONTROL";
  src = ../.;
  description = "Reach and control your phones and computers over KDE Connect";
  module_description = "which reaches phones and computers over KDE Connect and controls them from a web page";
  desktop_comment = "Reach and control your phones and computers";
  desktop_categories = [ "Utility" ];
  port = 7780;
  # The daemon's libp2p sync port, TCP and UDP, which the module's syncPort defaults to and openFirewall opens.
  sync_port = 23933;
  database_file = "control.db";
  sync_example = "https://control.example.org/api/";
  link_scheme = "x-control";
  # usocket passes Bluetooth sockets over D-Bus.
  native_modules = [ "usocket" ];
  # The daemon shows notifications with notify-send and opens a clicked one with xdg-open.
  desktop_path = pkgs: [ pkgs.libnotify pkgs.xdg-utils ];
}
