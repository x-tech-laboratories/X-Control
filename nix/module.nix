# X-Control's own options beside X-App's services.x-control: how the server appears to devices and reaches them over
# KDE Connect, its link to Home Assistant and its System Bridge server, each written into the server's config file,
# with KDE Connect's ports in the firewall and the broker's password handed over as a credential. The older
# passwordHashFile still sets adminsFile.
{ config, lib, ... }:
let
  cfg = config.services.x-control;
  inherit (lib) mkEnableOption mkIf mkOption types;
in
{
  imports = [
    (lib.mkRenamedOptionModule [ "services" "x-control" "passwordHashFile" ] [ "services" "x-control" "adminsFile" ])
  ];

  options.services.x-control = {
    deviceName = mkOption {
      type = types.nullOr types.str;
      default = null;
      example = "Home server";
      description = "The name phones and computers show for this server; the host name when unset.";
    };

    discovery = mkOption {
      type = types.bool;
      default = true;
      description = "Find devices on the local network by broadcast; off, they are reached only by address.";
    };

    bluetooth = mkOption {
      type = types.bool;
      default = false;
      description = "Reach bonded phones over Bluetooth through BlueZ; the service user needs BlueZ's D-Bus policy to allow it.";
    };

    homeAssistant = {
      enable = mkEnableOption "publishing this server's readings and controls to Home Assistant over MQTT; Settings on the page can still change it";

      broker = mkOption {
        type = types.str;
        default = "";
        example = "mqtt://homeassistant.local:1883";
        description = "The MQTT broker Home Assistant listens on, as mqtt:// or mqtts://.";
      };

      username = mkOption {
        type = types.str;
        default = "";
        description = "The name X-Control signs in to the broker with.";
      };

      passwordFile = mkOption {
        type = types.nullOr types.str;
        default = null;
        example = "/var/lib/secrets/x-control-mqtt";
        description = "A file holding the broker's password.";
      };

      discoveryPrefix = mkOption {
        type = types.str;
        default = "homeassistant";
        description = "The topic Home Assistant reads MQTT discovery from.";
      };

      baseTopic = mkOption {
        type = types.str;
        default = "x-control";
        description = "The topic this server's readings are published under, followed by its KDE Connect id.";
      };
    };

    systemBridge = {
      enable = mkEnableOption "a System Bridge server, so Home Assistant's System Bridge integration reads and controls this machine; Settings on the page can still change it";

      port = mkOption {
        type = types.port;
        default = 9170;
        description = "The port System Bridge clients reach the server on.";
      };

      openFirewall = mkOption {
        type = types.bool;
        default = false;
        description = "Open the System Bridge port in the firewall.";
      };
    };
  };

  config = mkIf cfg.enable {
    services.x-control.serverConfig = {
      device_name = cfg.deviceName;
      kdeconnect = {
        inherit (cfg) discovery bluetooth;
      };
      system_bridge = {
        enabled = cfg.systemBridge.enable;
        inherit (cfg.systemBridge) port;
      };
      home_assistant = {
        enabled = cfg.homeAssistant.enable;
        inherit (cfg.homeAssistant) broker username;
        discovery_prefix = cfg.homeAssistant.discoveryPrefix;
        base_topic = cfg.homeAssistant.baseTopic;
      }
      // lib.optionalAttrs (cfg.homeAssistant.passwordFile != null) {
        # systemd hands the password over as a credential, so the dynamic user can read it.
        password_credential = "mqtt-password";
      };
    };

    systemd.services.x-control.serviceConfig = {
      LoadCredential = lib.optional (cfg.homeAssistant.passwordFile != null) "mqtt-password:${cfg.homeAssistant.passwordFile}";
      # Devices keep reaching the server, so it comes back whatever stopped it.
      Restart = lib.mkForce "always";
    };

    networking.firewall = lib.mkMerge [
      (mkIf cfg.openFirewall {
        allowedTCPPortRanges = [ { from = 1716; to = 1764; } ];
        allowedUDPPortRanges = [ { from = 1716; to = 1764; } ];
      })
      (mkIf (cfg.systemBridge.enable && cfg.systemBridge.openFirewall) {
        allowedTCPPorts = [ cfg.systemBridge.port ];
      })
    ];
  };
}
