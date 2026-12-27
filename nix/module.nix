# X-Control's own part beside X-App's services.x-control: the older name of an option, the options an older X-Control had
# for KDE Connect, Home Assistant and System Bridge, each saying it is gone, and a restart whatever stopped the server.
{ config, lib, ... }:
let
  gone = path: lib.mkRemovedOptionModule ([ "services" "x-control" ] ++ path) "X-Control reaches your devices only through its own sync now; remove this option.";
in
{
  imports = [
    (lib.mkRenamedOptionModule [ "services" "x-control" "passwordHashFile" ] [ "services" "x-control" "adminsFile" ])
    (gone [ "deviceName" ])
    (gone [ "discovery" ])
    (gone [ "bluetooth" ])
  ]
  ++ map (name: gone [ "homeAssistant" name ]) [ "enable" "broker" "username" "passwordFile" "discoveryPrefix" "baseTopic" ]
  ++ map (name: gone [ "systemBridge" name ]) [ "enable" "port" "openFirewall" ];

  config = lib.mkIf config.services.x-control.enable {
    # Devices keep reaching the server, so it comes back whatever stopped it.
    systemd.services.x-control.serviceConfig.Restart = lib.mkForce "always";
  };
}
