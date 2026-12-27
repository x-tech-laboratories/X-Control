# X-Control's own part beside X-App's services.x-control: the older name of an option, the options an older X-Control had
# for KDE Connect, Home Assistant and System Bridge, ignored with a warning, and a restart whatever stopped the server.
{ config, lib, options, ... }:
let
  # A host that still sets one keeps building.
  retired = [
    [ "deviceName" ]
    [ "discovery" ]
    [ "bluetooth" ]
  ]
  ++ map (name: [ "homeAssistant" name ]) [ "enable" "broker" "username" "passwordFile" "discoveryPrefix" "baseTopic" ]
  ++ map (name: [ "systemBridge" name ]) [ "enable" "port" "openFirewall" ];
  # Without a default, so the option is defined only where a host sets it.
  ignored = path: lib.setAttrByPath ([ "services" "x-control" ] ++ path) (lib.mkOption {
    type = lib.types.anything;
    visible = false;
    description = "Does nothing; X-Control reaches devices only through its own sync.";
  });
  is_set = path: (lib.getAttrFromPath ([ "services" "x-control" ] ++ path) options).isDefined;
in
{
  imports = [
    (lib.mkRenamedOptionModule [ "services" "x-control" "passwordHashFile" ] [ "services" "x-control" "adminsFile" ])
  ]
  ++ map (path: { options = ignored path; }) retired;

  config = lib.mkMerge [
    {
      warnings = map (path: "The option services.x-control.${lib.concatStringsSep "." path} no longer does anything and can be removed.") (lib.filter is_set retired);
    }
    (lib.mkIf config.services.x-control.enable {
      # Devices keep reaching the server, so it comes back whatever stopped it.
      systemd.services.x-control.serviceConfig.Restart = lib.mkForce "always";
    })
  ];
}
