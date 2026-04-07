import 'dart:convert';
import 'dart:html' as html;
import 'package:flutter/material.dart';
import 'package:uuid/uuid.dart';
import 'models/panel_types.dart';
import 'widgets/scene_viewer_widget.dart';
import 'services/export_service.dart';

void main() {
  runApp(const PartitionCalcApp());
}

class PartitionCalcApp extends StatelessWidget {
  const PartitionCalcApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'PartitionCalc 3D',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(
          seedColor: Colors.blue,
          brightness: Brightness.light,
        ),
        useMaterial3: true,
        fontFamily: 'Roboto',
      ),
      home: const PartitionCalcHomePage(),
    );
  }
}

class PartitionCalcHomePage extends StatefulWidget {
  const PartitionCalcHomePage({super.key});

  @override
  State<PartitionCalcHomePage> createState() => _PartitionCalcHomePageState();
}

class _PartitionCalcHomePageState extends State<PartitionCalcHomePage> {
  List<Panel> _panels = [];
  String? _selectedPanelId;
  
  final _dxfExporter = DxfExporter();
  final _excelExporter = ExcelExporter();
  final _uuid = const Uuid();

  Panel? get _selectedPanel => 
    _panels.where((p) => p.id == _selectedPanelId).firstOrNull;

  /// Расчет позиции боковой панели
  Offset _calculateSidePanelPosition(Panel facade, Panel sidePanel) {
    double x = facade.position.x;
    double z = facade.position.z;
    final parentRotY = facade.rotation.y;

    final position = sidePanel.attachmentPosition!;
    final sidePanelWidth = sidePanel.width;
    final installation = sidePanel.installation!;

    double parentEdgeOffset = 0;
    if (position == SidePanelPosition.left) {
      parentEdgeOffset = -facade.width / 2;
    } else if (position == SidePanelPosition.right) {
      parentEdgeOffset = facade.width / 2;
    }

    final zSign = installation == SidePanelInstallation.outside ? 1 : -1;
    final sidePanelCenterOffset = zSign * (sidePanelWidth / 2 + PANEL_THICKNESS / 2);

    // Поворот смещений
    final rotatedEdgeX = math.cos(parentRotY) * parentEdgeOffset;
    final rotatedEdgeZ = math.sin(parentRotY) * parentEdgeOffset;

    final rotatedSidePanelOffsetX = math.cos(parentRotY + math.pi / 2) * sidePanelCenterOffset;
    final rotatedSidePanelOffsetZ = math.sin(parentRotY + math.pi / 2) * sidePanelCenterOffset;

    x += rotatedEdgeX + rotatedSidePanelOffsetX;
    z += rotatedEdgeZ + rotatedSidePanelOffsetZ;

    return Offset(x, z);
  }

  /// Пересчет позиций всех панелей
  List<Panel> _repositionPanels(List<Panel> panels) {
    final panelMap = <String, Panel>{};
    for (final p in panels) {
      panelMap[p.id] = p.copyWith();
    }

    // Фасадные и дверные панели в линию
    final inlinePanels = panelMap.values
        .where((p) => p.type == PanelType.facade || p.type == PanelType.leaf)
        .toList();
    inlinePanels.sort((a, b) => a.creationTime.compareTo(b.creationTime));

    final totalInlineWidth = inlinePanels.fold<double>(
          0,
          (sum, p) => sum + p.width,
        ) +
        math.max(0, inlinePanels.length - 1) * PANEL_GAP;
    
    double currentX = -totalInlineWidth / 2;

    for (final panel in inlinePanels) {
      final panelToUpdate = panelMap[panel.id]!;
      panelMap[panel.id] = panelToUpdate.copyWith(
        position: PanelPosition(
          x: currentX + panel.width / 2,
          y: panelToUpdate.position.y,
          z: 0,
        ),
        rotation: PanelRotation(x: 0, y: 0, z: 0),
      );
      currentX += panel.width + PANEL_GAP;
    }

    // Боковые панели
    final sidePanels = panelMap.values.where((p) => p.type == PanelType.side).toList();
    for (final sidePanel in sidePanels) {
      final sidePanelToUpdate = panelMap[sidePanel.id]!;
      final parent = panelMap[sidePanelToUpdate.attachedTo];
      if (parent != null) {
        final pos = _calculateSidePanelPosition(parent, sidePanelToUpdate);
        panelMap[sidePanel.id] = sidePanelToUpdate.copyWith(
          position: PanelPosition(
            x: pos.dx,
            y: sidePanelToUpdate.position.y,
            z: pos.dy,
          ),
          rotation: PanelRotation(
            x: 0,
            y: parent.rotation.y + math.pi / 2,
            z: 0,
          ),
        );
      }
    }

    return panelMap.values.toList();
  }

  /// Добавить панель
  void _addPanel(PanelType type) {
    setState(() {
      final creationTime = DateTime.now().millisecondsSinceEpoch;
      final newPanel = Panel(
        id: 'panel_$creationTime',
        type: type,
        width: type == PanelType.leaf ? 800 : 1200,
        height: _selectedPanel?.height ?? 2100,
        creationTime: creationTime,
        framingProfiles: {
          FramingProfileSide.top: FramingProfile()..length = type == PanelType.leaf ? 800 : 1200,
          FramingProfileSide.bottom: FramingProfile()..length = type == PanelType.leaf ? 800 : 1200,
          FramingProfileSide.left: FramingProfile()..length = 2100,
          FramingProfileSide.right: FramingProfile()..length = 2100,
        },
        position: PanelPosition(x: 0, y: (_selectedPanel?.height ?? 2100) / 2, z: 0),
        rotation: PanelRotation(x: 0, y: 0, z: 0),
        rotationPivot: RotationPivot.center,
        hinges: type == PanelType.leaf ? 2 : null,
        lock: type == PanelType.leaf ? true : null,
        openingDirection: type == PanelType.leaf ? OpeningDirection.right : null,
      );

      // Наследование высоты
      if (_selectedPanel != null) {
        newPanel.height = _selectedPanel!.height;
        newPanel.position = PanelPosition(
          x: 0,
          y: _selectedPanel!.position.y,
          z: 0,
        );
        
        if (type == PanelType.side) {
          newPanel.attachedTo = _selectedPanel!.id;
          newPanel.attachmentPosition = SidePanelPosition.right;
          newPanel.installation = SidePanelInstallation.outside;
          newPanel.width = 1000;
          newPanel.rotation = PanelRotation(
            x: 0,
            y: _selectedPanel!.rotation.y + math.pi / 2,
            z: 0,
          );
        } else if (type == PanelType.facade || type == PanelType.leaf) {
          newPanel.rotation = PanelRotation(
            x: 0,
            y: _selectedPanel!.rotation.y,
            z: 0,
          );
        }
      } else {
        if (type == PanelType.side) {
          _showSnackBar('Выберите панель для прикрепления боковой панели');
          return;
        }
      }

      // Обновляем длину профилей
      newPanel.framingProfiles[FramingProfileSide.top]!.length = newPanel.width;
      newPanel.framingProfiles[FramingProfileSide.bottom]!.length = newPanel.width;
      newPanel.framingProfiles[FramingProfileSide.left]!.length = newPanel.height;
      newPanel.framingProfiles[FramingProfileSide.right]!.length = newPanel.height;

      _panels.add(newPanel);
      _panels = _repositionPanels(_panels);
      
      final addedPanel = _panels.firstWhere((p) => p.id == newPanel.id);
      _selectedPanelId = addedPanel.id;
    });
  }

  /// Обновить панель
  void _updatePanel(String id, Panel updates) {
    setState(() {
      final index = _panels.indexWhere((p) => p.id == id);
      if (index == -1) return;

      bool needsReposition = false;
      
      // Обновление высоты для всех панелей
      if (updates.height != _panels[index].height && updates.height != null) {
        final newHeight = updates.height!;
        _panels = _panels.map((p) {
          if (p.height != newHeight) {
            return p.copyWith(
              height: newHeight,
              position: p.position.copyWith(y: newHeight / 2),
              framingProfiles: {
                ...p.framingProfiles,
                FramingProfileSide.left: p.framingProfiles[FramingProfileSide.left]!.copyWith(length: newHeight),
                FramingProfileSide.right: p.framingProfiles[FramingProfileSide.right]!.copyWith(length: newHeight),
              },
            );
          }
          return p;
        }).toList();
      }

      final oldPanel = _panels[index];
      final updatedPanel = oldPanel.copyWith(
        width: updates.width,
        height: updates.height,
        rotation: updates.rotation,
        rotationPivot: updates.rotationPivot,
        attachmentPosition: updates.attachmentPosition,
        installation: updates.installation,
        framingProfiles: updates.framingProfiles,
        legs: updates.legs,
        hinges: updates.hinges,
        lock: updates.lock,
        openingDirection: updates.openingDirection,
      );

      // Проверка необходимости пересчета позиций
      if (updates.width != oldPanel.width ||
          updates.attachmentPosition != oldPanel.attachmentPosition ||
          updates.installation != oldPanel.installation ||
          (updates.rotation != null && updates.rotation!.y != oldPanel.rotation.y)) {
        needsReposition = true;
      }

      _panels[index] = updatedPanel;

      // Обновление длины профилей при изменении размеров
      if (updates.width != null) {
        _panels[index].framingProfiles[FramingProfileSide.top]!.length = updates.width!;
        _panels[index].framingProfiles[FramingProfileSide.bottom]!.length = updates.width!;
      }
      if (updates.height != null) {
        _panels[index].framingProfiles[FramingProfileSide.left]!.length = updates.height!;
        _panels[index].framingProfiles[FramingProfileSide.right]!.length = updates.height!;
      }

      if (needsReposition) {
        _panels = _repositionPanels(_panels);
      }
    });
  }

  /// Удалить панель
  void _deletePanel(String id) {
    setState(() {
      final panelsToDelete = <String>{};
      final queue = [id];

      while (queue.isNotEmpty) {
        final currentId = queue.removeLast();
        panelsToDelete.add(currentId);
        for (final p in _panels) {
          if (p.attachedTo == currentId) {
            queue.add(p.id);
          }
        }
      }

      final remainingPanels = _panels.where((p) => !panelsToDelete.has(p.id)).toList();

      // Выбор новой выделенной панели
      if (_selectedPanelId != null && panelsToDelete.contains(_selectedPanelId!)) {
        final panelToRemove = _panels.firstWhere((p) => p.id == id);
        final parent = _panels.firstWhere(
          (p) => p.id == panelToRemove.attachedTo,
          orElse: () => _panels.first,
        );
        
        if (parent.id != panelToRemove.attachedTo) {
          final remainingRootPanels = remainingPanels
              .where((p) => p.attachedTo == null)
              .toList();
          remainingRootPanels.sort((a, b) => a.creationTime.compareTo(b.creationTime));
          _selectedPanelId = remainingRootPanels.isNotEmpty ? remainingRootPanels.first.id : null;
        } else {
          _selectedPanelId = parent.id;
        }
      }

      _panels = _repositionPanels(remainingPanels);
    });
  }

  /// Экспорт в PNG
  Future<void> _exportToPng() async {
    // Реализация через JavaScript канал WebView
    _showSnackBar('Экспорт PNG...');
  }

  /// Экспорт в GLTF
  Future<void> _exportToGltf() async {
    _showSnackBar('Экспорт 3D (GLTF)...');
  }

  /// Экспорт в DXF
  void _exportToDxf() {
    try {
      final dxfString = _dxfExporter.exportToDxf(_panels);
      final timestamp = DateTime.now().millisecondsSinceEpoch;
      final filename = 'panels_$timestamp.dxf';
      
      // Скачивание файла через браузер
      final blob = html.Blob([dxfString], 'application/dxf');
      final url = html.Url.createObjectUrlFromBlob(blob);
      final anchor = html.AnchorElement(href: url)
        ..setAttribute('download', filename)
        ..click();
      html.Url.revokeObjectUrl(url);
      
      _showSnackBar('DXF файл экспортирован');
    } catch (e) {
      _showSnackBar('Ошибка экспорта DXF: $e');
    }
  }

  /// Экспорт в Excel
  Future<void> _exportToExcel() async {
    try {
      final bytes = await _excelExporter.exportToExcel(_panels);
      final timestamp = DateTime.now().millisecondsSinceEpoch;
      final filename = 'partition_details_$timestamp.csv';
      
      // Для простоты экспортируем как CSV
      final blob = html.Blob([bytes], 'text/csv');
      final url = html.Url.createObjectUrlFromBlob(blob);
      final anchor = html.AnchorElement(href: url)
        ..setAttribute('download', filename)
        ..click();
      html.Url.revokeObjectUrl(url);
      
      _showSnackBar('Excel (CSV) файл экспортирован');
    } catch (e) {
      _showSnackBar('Ошибка экспорта Excel: $e');
    }
  }

  void _showSnackBar(String message) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(message)),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Row(
        children: [
          // Боковая панель
          _buildSidebar(),
          
          // Основная область с 3D сценой
          Expanded(
            child: Stack(
              children: [
                // 3D Viewer
                SceneViewerWidget(
                  panels: _panels,
                  selectedPanelId: _selectedPanelId,
                  onPanelSelect: (id) {
                    setState(() {
                      _selectedPanelId = id;
                    });
                  },
                ),
                
                // Кнопки экспорта
                Positioned(
                  top: 8,
                  right: 8,
                  child: Row(
                    children: [
                      _buildExportButton(
                        icon: Icons.table_chart,
                        label: 'Excel',
                        onPressed: _exportToExcel,
                      ),
                      const SizedBox(width: 8),
                      _buildExportButton(
                        icon: Icons.image,
                        label: 'PNG',
                        onPressed: _exportToPng,
                      ),
                      const SizedBox(width: 8),
                      _buildExportButton(
                        icon: Icons.view_in_ar,
                        label: '3D',
                        onPressed: _exportToGltf,
                      ),
                      const SizedBox(width: 8),
                      _buildExportButton(
                        icon: Icons.description,
                        label: 'DXF',
                        onPressed: _exportToDxf,
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildSidebar() {
    return Container(
      width: 320,
      decoration: BoxDecoration(
        color: Theme.of(context).colorScheme.surface,
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(0.1),
            blurRadius: 4,
          ),
        ],
      ),
      child: Column(
        children: [
          // Заголовок
          Container(
            padding: const EdgeInsets.all(16),
            color: Theme.of(context).colorScheme.primary,
            child: Row(
              children: [
                Icon(
                  Icons.view_in_ar,
                  color: Theme.of(context).colorScheme.onPrimary,
                  size: 32,
                ),
                const SizedBox(width: 12),
                Text(
                  'PartitionCalc 3D',
                  style: TextStyle(
                    fontSize: 20,
                    fontWeight: FontWeight.bold,
                    color: Theme.of(context).colorScheme.onPrimary,
                  ),
                ),
              ],
            ),
          ),
          
          Expanded(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  // Добавление панелей
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Добавить панели',
                            style: Theme.of(context).textTheme.titleMedium,
                          ),
                          const SizedBox(height: 12),
                          ElevatedButton.icon(
                            onPressed: () => _addPanel(PanelType.facade),
                            icon: const Icon(Icons.view_agenda),
                            label: const Text('Фасадная'),
                          ),
                          const SizedBox(height: 8),
                          ElevatedButton.icon(
                            onPressed: () => _addPanel(PanelType.leaf),
                            icon: const Icon(Icons.door_front_door),
                            label: const Text('Дверное полотно'),
                          ),
                          const SizedBox(height: 8),
                          ElevatedButton.icon(
                            onPressed: _selectedPanel != null
                                ? () => _addPanel(PanelType.side)
                                : null,
                            icon: const Icon(Icons.panorama_horizontal),
                            label: const Text('Боковая панель'),
                          ),
                        ],
                      ),
                    ),
                  ),
                  
                  const SizedBox(height: 16),
                  
                  // Свойства выбранной панели
                  if (_selectedPanel != null) ...[
                    Card(
                      child: Padding(
                        padding: const EdgeInsets.all(16),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                Text(
                                  'Свойства',
                                  style: Theme.of(context).textTheme.titleMedium,
                                ),
                                IconButton(
                                  icon: const Icon(Icons.delete, color: Colors.red),
                                  onPressed: () => _deletePanel(_selectedPanel!.id),
                                ),
                              ],
                            ),
                            const SizedBox(height: 8),
                            Text(
                              '${_getPanelTypeName(_selectedPanel!.type)}',
                              style: Theme.of(context).textTheme.titleSmall,
                            ),
                            Text(
                              _selectedPanel!.id,
                              style: Theme.of(context).textTheme.bodySmall,
                            ),
                            const Divider(),
                            
                            // Размеры
                            Row(
                              children: [
                                Expanded(
                                  child: TextField(
                                    decoration: const InputDecoration(
                                      labelText: 'Ширина (мм)',
                                      border: OutlineInputBorder(),
                                    ),
                                    keyboardType: TextInputType.number,
                                    controller: TextEditingController(
                                      text: _selectedPanel!.width.toStringAsFixed(0),
                                    ),
                                    onChanged: (value) {
                                      final width = double.tryParse(value) ?? 0;
                                      _updatePanel(
                                        _selectedPanel!.id,
                                        Panel(
                                          id: _selectedPanel!.id,
                                          type: _selectedPanel!.type,
                                          width: width,
                                          height: _selectedPanel!.height,
                                          creationTime: _selectedPanel!.creationTime,
                                        ),
                                      );
                                    },
                                  ),
                                ),
                                const SizedBox(width: 8),
                                Expanded(
                                  child: TextField(
                                    decoration: const InputDecoration(
                                      labelText: 'Высота (мм)',
                                      border: OutlineInputBorder(),
                                    ),
                                    keyboardType: TextInputType.number,
                                    controller: TextEditingController(
                                      text: _selectedPanel!.height.toStringAsFixed(0),
                                    ),
                                    onChanged: (value) {
                                      final height = double.tryParse(value) ?? 0;
                                      _updatePanel(
                                        _selectedPanel!.id,
                                        Panel(
                                          id: _selectedPanel!.id,
                                          type: _selectedPanel!.type,
                                          width: _selectedPanel!.width,
                                          height: height,
                                          creationTime: _selectedPanel!.creationTime,
                                        ),
                                      );
                                    },
                                  ),
                                ),
                              ],
                            ),
                            
                            const SizedBox(height: 16),
                            
                            // Профили обрамления
                            Text(
                              'Профили обрамления',
                              style: Theme.of(context).textTheme.titleSmall,
                            ),
                            const SizedBox(height: 8),
                            ..._buildFramingProfileSections(),
                            
                            // Фурнитура для дверного полотна
                            if (_selectedPanel!.type == PanelType.leaf) ...[
                              const Divider(),
                              Text(
                                'Фурнитура',
                                style: Theme.of(context).textTheme.titleSmall,
                              ),
                              const SizedBox(height: 8),
                              Row(
                                children: [
                                  Expanded(
                                    child: TextField(
                                      decoration: const InputDecoration(
                                        labelText: 'Петли',
                                        border: OutlineInputBorder(),
                                      ),
                                      keyboardType: TextInputType.number,
                                      controller: TextEditingController(
                                        text: (_selectedPanel!.hinges ?? 2).toString(),
                                      ),
                                      onChanged: (value) {
                                        final hinges = int.tryParse(value) ?? 2;
                                        _updatePanel(
                                          _selectedPanel!.id,
                                          Panel(
                                            id: _selectedPanel!.id,
                                            type: _selectedPanel!.type,
                                            width: _selectedPanel!.width,
                                            height: _selectedPanel!.height,
                                            creationTime: _selectedPanel!.creationTime,
                                            hinges: hinges,
                                          ),
                                        );
                                      },
                                    ),
                                  ),
                                  const SizedBox(width: 8),
                                  Expanded(
                                    child: CheckboxListTile(
                                      title: const Text('Замок'),
                                      value: _selectedPanel!.lock ?? false,
                                      onChanged: (value) {
                                        _updatePanel(
                                          _selectedPanel!.id,
                                          Panel(
                                            id: _selectedPanel!.id,
                                            type: _selectedPanel!.type,
                                            width: _selectedPanel!.width,
                                            height: _selectedPanel!.height,
                                            creationTime: _selectedPanel!.creationTime,
                                            lock: value,
                                          ),
                                        );
                                      },
                                      controlAffinity: ListTileControlAffinity.leading,
                                      contentPadding: EdgeInsets.zero,
                                    ),
                                  ),
                                ],
                              ),
                            ],
                          ],
                        ),
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  List<Widget> _buildFramingProfileSections() {
    final sides = FramingProfileSide.values;
    return sides.map((side) {
      final profile = _selectedPanel!.framingProfiles[side]!;
      return ExpansionTile(
        title: Text(_getSideName(side)),
        initiallyExpanded: profile.enabled,
        leading: Checkbox(
          value: profile.enabled,
          onChanged: (value) {
            final newProfiles = Map<FramingProfileSide, FramingProfile>.from(
              _selectedPanel!.framingProfiles,
            );
            newProfiles[side] = profile.copyWith(enabled: value ?? false);
            _updatePanel(
              _selectedPanel!.id,
              Panel(
                id: _selectedPanel!.id,
                type: _selectedPanel!.type,
                width: _selectedPanel!.width,
                height: _selectedPanel!.height,
                creationTime: _selectedPanel!.creationTime,
                framingProfiles: newProfiles,
              ),
            );
          },
        ),
        children: [
          if (profile.enabled) ...[
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
              child: Column(
                children: [
                  DropdownButtonFormField<ProfileType>(
                    decoration: const InputDecoration(labelText: 'Тип профиля'),
                    value: profile.profileType,
                    items: const [
                      DropdownMenuItem(value: ProfileType.wideU, child: Text('П-широкий')),
                      DropdownMenuItem(value: ProfileType.narrowU, child: Text('П-узкий')),
                      DropdownMenuItem(value: ProfileType.frame, child: Text('Рама')),
                    ],
                    onChanged: (value) {
                      if (value == null) return;
                      final newProfiles = Map<FramingProfileSide, FramingProfile>.from(
                        _selectedPanel!.framingProfiles,
                      );
                      newProfiles[side] = profile.copyWith(profileType: value);
                      _updatePanel(
                        _selectedPanel!.id,
                        Panel(
                          id: _selectedPanel!.id,
                          type: _selectedPanel!.type,
                          width: _selectedPanel!.width,
                          height: _selectedPanel!.height,
                          creationTime: _selectedPanel!.creationTime,
                          framingProfiles: newProfiles,
                        ),
                      );
                    },
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    decoration: const InputDecoration(
                      labelText: 'Длина (мм)',
                      border: OutlineInputBorder(),
                    ),
                    keyboardType: TextInputType.number,
                    controller: TextEditingController(
                      text: profile.length.toStringAsFixed(0),
                    ),
                    onChanged: (value) {
                      final length = double.tryParse(value) ?? 0;
                      final newProfiles = Map<FramingProfileSide, FramingProfile>.from(
                        _selectedPanel!.framingProfiles,
                      );
                      newProfiles[side] = profile.copyWith(length: length);
                      _updatePanel(
                        _selectedPanel!.id,
                        Panel(
                          id: _selectedPanel!.id,
                          type: _selectedPanel!.type,
                          width: _selectedPanel!.width,
                          height: _selectedPanel!.height,
                          creationTime: _selectedPanel!.creationTime,
                          framingProfiles: newProfiles,
                        ),
                      );
                    },
                  ),
                ],
              ),
            ),
          ],
        ],
      );
    }).toList();
  }

  Widget _buildExportButton({
    required IconData icon,
    required String label,
    required VoidCallback onPressed,
  }) {
    return ElevatedButton.icon(
      onPressed: onPressed,
      icon: Icon(icon, size: 18),
      label: Text(label, style: const TextStyle(fontSize: 12)),
      style: ElevatedButton.styleFrom(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      ),
    );
  }

  String _getPanelTypeName(PanelType type) {
    switch (type) {
      case PanelType.facade:
        return 'Фасадная панель';
      case PanelType.leaf:
        return 'Дверное полотно';
      case PanelType.side:
        return 'Боковая панель';
    }
  }

  String _getSideName(FramingProfileSide side) {
    switch (side) {
      case FramingProfileSide.top:
        return 'Верх';
      case FramingProfileSide.bottom:
        return 'Низ';
      case FramingProfileSide.left:
        return 'Лево';
      case FramingProfileSide.right:
        return 'Право';
    }
  }
}
