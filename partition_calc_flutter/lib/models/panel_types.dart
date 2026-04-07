/// Типы панелей
enum PanelType {
  facade,  // Фасадная панель
  leaf,    // Дверное полотно
  side,    // Боковая панель
}

/// Позиция боковой панели относительно родительской
enum SidePanelPosition {
  center,
  left,
  right,
}

/// Сторона профиля обрамления
enum FramingProfileSide {
  top,
  bottom,
  left,
  right,
}

/// Направление открывания двери
enum OpeningDirection {
  left,
  right,
}

/// Точка вращения (pivot)
enum RotationPivot {
  left,
  center,
  right,
}

/// Установка боковой панели
enum SidePanelInstallation {
  inside,
  outside,
}

/// Направление расширения вертикального профиля
enum VerticalProfileExtension {
  up,
  down,
  symmetric,
}

/// Направление расширения горизонтального профиля
enum HorizontalProfileExtension {
  left,
  right,
  symmetric,
}

/// Тип профиля
enum ProfileType {
  wideU,    // П-широкий
  narrowU,  // П-узкий
  frame,    // Профиль рамы
}

/// Расширение направления для сериализации
extension ProfileExtension on dynamic {
  String toExtensionString() {
    if (this is VerticalProfileExtension) {
      switch (this as VerticalProfileExtension) {
        case VerticalProfileExtension.up: return 'up';
        case VerticalProfileExtension.down: return 'down';
        case VerticalProfileExtension.symmetric: return 'symmetric';
      }
    } else if (this is HorizontalProfileExtension) {
      switch (this as HorizontalProfileExtension) {
        case HorizontalProfileExtension.left: return 'left';
        case HorizontalProfileExtension.right: return 'right';
        case HorizontalProfileExtension.symmetric: return 'symmetric';
      }
    }
    return '';
  }
  
  static T fromString<T extends Enum>(String value, List<T> values) {
    return values.firstWhere(
      (e) => e.name.toLowerCase() == value.toLowerCase(),
      orElse: () => values.first,
    );
  }
}

/// Профиль обрамления
class FramingProfile {
  bool enabled;
  double length;
  dynamic extensionDirection; // VerticalProfileExtension | HorizontalProfileExtension
  ProfileType profileType;

  FramingProfile({
    this.enabled = false,
    this.length = 0,
    this.extensionDirection = VerticalProfileExtension.up,
    this.profileType = ProfileType.wideU,
  });

  Map<String, dynamic> toJson() {
    return {
      'enabled': enabled,
      'length': length,
      'extensionDirection': _extensionDirectionToString(extensionDirection),
      'profileType': profileType.name,
    };
  }

  factory FramingProfile.fromJson(Map<String, dynamic> json) {
    return FramingProfile(
      enabled: json['enabled'] ?? false,
      length: (json['length'] ?? 0).toDouble(),
      extensionDirection: json['extensionDirection'] ?? 'up',
      profileType: ProfileType.values.firstWhere(
        (e) => e.name == json['profileType'],
        orElse: () => ProfileType.wideU,
      ),
    );
  }

  String _extensionDirectionToString(dynamic direction) {
    if (direction is Enum) {
      return direction.name;
    }
    return direction.toString();
  }

  FramingProfile copyWith({
    bool? enabled,
    double? length,
    dynamic extensionDirection,
    ProfileType? profileType,
  }) {
    return FramingProfile(
      enabled: enabled ?? this.enabled,
      length: length ?? this.length,
      extensionDirection: extensionDirection ?? this.extensionDirection,
      profileType: profileType ?? this.profileType,
    );
  }
}

/// Панель
class Panel {
  final String id;
  final PanelType type;
  double width;  // мм
  double height; // мм
  final int creationTime;
  PanelPosition position;
  PanelRotation rotation;
  RotationPivot rotationPivot;
  
  // Для боковых панелей
  String? attachedTo;  // ID фасадной панели
  SidePanelPosition? attachmentPosition;
  SidePanelInstallation? installation;
  
  // Профили обрамления
  Map<FramingProfileSide, FramingProfile> framingProfiles;
  
  // Фурнитура
  int? legs;           // Ножки
  int? hinges;         // Петли
  bool? lock;          // Замок
  OpeningDirection? openingDirection;  // Направление открывания

  Panel({
    required this.id,
    required this.type,
    this.width = 1200,
    this.height = 2100,
    required this.creationTime,
    PanelPosition? position,
    PanelRotation? rotation,
    this.rotationPivot = RotationPivot.center,
    this.attachedTo,
    this.attachmentPosition,
    this.installation,
    Map<FramingProfileSide, FramingProfile>? framingProfiles,
    this.legs,
    this.hinges,
    this.lock,
    this.openingDirection,
  }) : position = position ?? PanelPosition(x: 0, y: height / 2, z: 0),
       rotation = rotation ?? PanelRotation(x: 0, y: 0, z: 0),
       framingProfiles = framingProfiles ?? _defaultFramingProfiles();

  static Map<FramingProfileSide, FramingProfile> _defaultFramingProfiles() {
    return {
      FramingProfileSide.top: FramingProfile(),
      FramingProfileSide.bottom: FramingProfile(),
      FramingProfileSide.left: FramingProfile(),
      FramingProfileSide.right: FramingProfile(),
    };
  }

  Panel copyWith({
    String? id,
    PanelType? type,
    double? width,
    double? height,
    int? creationTime,
    PanelPosition? position,
    PanelRotation? rotation,
    RotationPivot? rotationPivot,
    String? attachedTo,
    SidePanelPosition? attachmentPosition,
    SidePanelInstallation? installation,
    Map<FramingProfileSide, FramingProfile>? framingProfiles,
    int? legs,
    int? hinges,
    bool? lock,
    OpeningDirection? openingDirection,
  }) {
    return Panel(
      id: id ?? this.id,
      type: type ?? this.type,
      width: width ?? this.width,
      height: height ?? this.height,
      creationTime: creationTime ?? this.creationTime,
      position: position ?? this.position,
      rotation: rotation ?? this.rotation,
      rotationPivot: rotationPivot ?? this.rotationPivot,
      attachedTo: attachedTo ?? this.attachedTo,
      attachmentPosition: attachmentPosition ?? this.attachmentPosition,
      installation: installation ?? this.installation,
      framingProfiles: framingProfiles ?? this.framingProfiles,
      legs: legs ?? this.legs,
      hinges: hinges ?? this.hinges,
      lock: lock ?? this.lock,
      openingDirection: openingDirection ?? this.openingDirection,
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'type': type.name,
      'width': width,
      'height': height,
      'creationTime': creationTime,
      'position': position.toJson(),
      'rotation': rotation.toJson(),
      'rotationPivot': rotationPivot.name,
      if (attachedTo != null) 'attachedTo': attachedTo,
      if (attachmentPosition != null) 'attachmentPosition': attachmentPosition!.name,
      if (installation != null) 'installation': installation!.name,
      'framingProfiles': {
        for (var entry in framingProfiles.entries)
          entry.key.name: entry.value.toJson(),
      },
      if (legs != null) 'legs': legs,
      if (hinges != null) 'hinges': hinges,
      if (lock != null) 'lock': lock,
      if (openingDirection != null) 'openingDirection': openingDirection!.name,
    };
  }

  factory Panel.fromJson(Map<String, dynamic> json) {
    return Panel(
      id: json['id'] as String,
      type: PanelType.values.firstWhere(
        (e) => e.name == json['type'],
        orElse: () => PanelType.facade,
      ),
      width: (json['width'] ?? 1200).toDouble(),
      height: (json['height'] ?? 2100).toDouble(),
      creationTime: json['creationTime'] as int,
      position: PanelPosition.fromJson(json['position'] as Map<String, dynamic>),
      rotation: PanelRotation.fromJson(json['rotation'] as Map<String, dynamic>),
      rotationPivot: RotationPivot.values.firstWhere(
        (e) => e.name == json['rotationPivot'],
        orElse: () => RotationPivot.center,
      ),
      attachedTo: json['attachedTo'] as String?,
      attachmentPosition: json['attachmentPosition'] != null
          ? SidePanelPosition.values.firstWhere(
              (e) => e.name == json['attachmentPosition'],
            )
          : null,
      installation: json['installation'] != null
          ? SidePanelInstallation.values.firstWhere(
              (e) => e.name == json['installation'],
            )
          : null,
      framingProfiles: (json['framingProfiles'] as Map<String, dynamic>).map(
        (key, value) => MapEntry(
          FramingProfileSide.values.firstWhere(
            (e) => e.name == key,
            orElse: () => FramingProfileSide.top,
          ),
          FramingProfile.fromJson(value as Map<String, dynamic>),
        ),
      ),
      legs: json['legs'] as int?,
      hinges: json['hinges'] as int?,
      lock: json['lock'] as bool?,
      openingDirection: json['openingDirection'] != null
          ? OpeningDirection.values.firstWhere(
              (e) => e.name == json['openingDirection'],
            )
          : null,
    );
  }
}

/// Позиция панели в 3D пространстве
class PanelPosition {
  double x;
  double y;
  double z;

  PanelPosition({this.x = 0, this.y = 0, this.z = 0});

  Map<String, dynamic> toJson() {
    return {'x': x, 'y': y, 'z': z};
  }

  factory PanelPosition.fromJson(Map<String, dynamic> json) {
    return PanelPosition(
      x: (json['x'] ?? 0).toDouble(),
      y: (json['y'] ?? 0).toDouble(),
      z: (json['z'] ?? 0).toDouble(),
    );
  }

  PanelPosition copyWith({double? x, double? y, double? z}) {
    return PanelPosition(
      x: x ?? this.x,
      y: y ?? this.y,
      z: z ?? this.z,
    );
  }
}

/// Вращение панели
class PanelRotation {
  double x;
  double y;
  double z;

  PanelRotation({this.x = 0, this.y = 0, this.z = 0});

  Map<String, dynamic> toJson() {
    return {'x': x, 'y': y, 'z': z};
  }

  factory PanelRotation.fromJson(Map<String, dynamic> json) {
    return PanelRotation(
      x: (json['x'] ?? 0).toDouble(),
      y: (json['y'] ?? 0).toDouble(),
      z: (json['z'] ?? 0).toDouble(),
    );
  }

  PanelRotation copyWith({double? x, double? y, double? z}) {
    return PanelRotation(
      x: x ?? this.x,
      y: y ?? this.y,
      z: z ?? this.z,
    );
  }
}

// Константы
const double PANEL_THICKNESS = 18.0; // мм
const double PANEL_GAP = 0.0; // Зазор между фасадными панелями
