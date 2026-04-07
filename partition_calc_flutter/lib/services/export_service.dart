import 'dart:math' as math;
import 'dart:typed_data';
import 'package:flutter/material.dart';
import '../models/panel_types.dart';

/// Сервис для экспорта в DXF формат (AutoCAD 2000)
class DxfExporter {
  /// Экспортирует панели в DXF формат
  String exportToDxf(List<Panel> panels) {
    final buffer = StringBuffer();
    
    // Заголовок DXF файла (AutoCAD 2000)
    buffer.writeln('0');
    buffer.writeln('SECTION');
    buffer.writeln('2');
    buffer.writeln('HEADER');
    buffer.writeln('9');
    buffer.writeln('\$ACADVER');
    buffer.writeln('1');
    buffer.writeln('AC1014');  // AutoCAD 2000
    buffer.writeln('0');
    buffer.writeln('ENDSEC');

    // Таблицы
    buffer.writeln('0');
    buffer.writeln('SECTION');
    buffer.writeln('2');
    buffer.writeln('TABLES');
    
    // Таблица слоев
    buffer.writeln('0');
    buffer.writeln('TABLE');
    buffer.writeln('2');
    buffer.writeln('LAYER');
    
    // Слой по умолчанию
    buffer.writeln('0');
    buffer.writeln('LAYER');
    buffer.writeln('2');
    buffer.writeln('0');
    buffer.writeln('70');
    buffer.writeln('0');
    buffer.writeln('62');
    buffer.writeln('7');
    buffer.writeln('6');
    buffer.writeln('CONTINUOUS');
    
    buffer.writeln('0');
    buffer.writeln('ENDTAB');
    buffer.writeln('0');
    buffer.writeln('ENDSEC');

    // Блоки
    buffer.writeln('0');
    buffer.writeln('SECTION');
    buffer.writeln('2');
    buffer.writeln('BLOCKS');
    buffer.writeln('0');
    buffer.writeln('ENDSEC');

    // Объекты (entities)
    buffer.writeln('0');
    buffer.writeln('SECTION');
    buffer.writeln('2');
    buffer.writeln('ENTITIES');

    double xOffset = 0;
    const spacing = 100.0; // мм между панелями

    for (final panel in panels) {
      final width = panel.width;
      final height = panel.height;

      // Рисуем прямоугольник панели
      final points = [
        Offset(xOffset, 0),
        Offset(xOffset + width, 0),
        Offset(xOffset + width, height),
        Offset(xOffset, height),
        Offset(xOffset, 0), // Замыкаем
      ];

      // Полилиния
      buffer.writeln('0');
      buffer.writeln('POLYLINE');
      buffer.writeln('8');
      buffer.writeln('0');  // Слой
      buffer.writeln('66');
      buffer.writeln('1');  // Флаг вершин
      buffer.writeln('70');
      buffer.writeln('1');  // Замкнутая полилиния
      
      // Вершины
      for (final point in points) {
        buffer.writeln('0');
        buffer.writeln('VERTEX');
        buffer.writeln('8');
        buffer.writeln('0');
        buffer.writeln('10');
        buffer.writeln(point.dx.toStringAsFixed(2));
        buffer.writeln('20');
        buffer.writeln(point.dy.toStringAsFixed(2));
        buffer.writeln('30');
        buffer.writeln('0.00');
      }

      buffer.writeln('0');
      buffer.writeln('SEQEND');

      // Текст с размерами
      final textHeight = math.min(width, height) * 0.05;
      final textX = xOffset + width / 2;
      final textY = height / 2;
      final textContent = '${width.toInt()}x${height.toInt()}';

      buffer.writeln('0');
      buffer.writeln('TEXT');
      buffer.writeln('8');
      buffer.writeln('0');
      buffer.writeln('10');
      buffer.writeln(textX.toStringAsFixed(2));
      buffer.writeln('20');
      buffer.writeln(textY.toStringAsFixed(2));
      buffer.writeln('30');
      buffer.writeln('0.00');
      buffer.writeln('40');
      buffer.writeln(textHeight.toStringAsFixed(2));
      buffer.writeln('1');
      buffer.writeln(textContent);
      buffer.writeln('50');
      buffer.writeln('0.00');  // Вращение текста

      xOffset += width + spacing;
    }

    buffer.writeln('0');
    buffer.writeln('ENDSEC');

    // Конец файла
    buffer.writeln('0');
    buffer.writeln('EOF');

    return buffer.toString();
  }

  /// Сохраняет DXF файл
  void saveDxfFile(List<Panel> panels, Function(String dxfString, String filename) onSave) {
    final dxfString = exportToDxf(panels);
    final timestamp = DateTime.now().millisecondsSinceEpoch;
    onSave(dxfString, 'panels_$timestamp.dxf');
  }
}

/// Сервис для экспорта в Excel
class ExcelExporter {
  /// Экспортирует данные панелей в Excel формат
  Future<Uint8List> exportToExcel(
    List<Panel> panels, {
    Uint8List? previewImage,
  }) async {
    // Простая реализация через CSV-подобный формат
    // Для полноценного Excel потребуется библиотека excel
    
    final buffer = StringBuffer();
    
    // Лист 1: Карта комплектации
    buffer.writeln('Карта комплектации');
    buffer.writeln();
    
    final totalPanels = panels.length;
    final totalArea = panels.fold<double>(
      0,
      (sum, p) => sum + (p.width * p.height) / 1_000_000,
    );
    
    // Фильтруем фасадные и дверные панели для расчета общей ширины
    final facadeAndLeafPanels = panels.where((p) => 
      p.type == PanelType.facade || p.type == PanelType.leaf
    ).toList();
    
    double minX = 0, maxX = 0;
    if (facadeAndLeafPanels.isNotEmpty) {
      minX = facadeAndLeafPanels.map((p) => p.position.x - p.width / 2).reduce(math.min);
      maxX = facadeAndLeafPanels.map((p) => p.position.x + p.width / 2).reduce(math.max);
    }
    final totalWidth = maxX - minX;
    
    final mainHeight = panels.isNotEmpty ? panels.first.height : 0;
    const legHeight = 170.0;
    final totalStructureHeight = mainHeight + legHeight;
    
    final sidePanel = panels.where((p) => p.type == PanelType.side).firstOrNull;
    final sidePanelWidth = sidePanel?.width ?? 0;
    
    final constructionArea = (totalWidth * totalStructureHeight) / 1_000_000;
    
    buffer.writeln('Количество:,${totalPanels.toStringAsFixed(0)}');
    buffer.writeln('Площадь:,${totalArea.toStringAsFixed(2).replaceAll('.', ',')}');
    buffer.writeln();
    buffer.writeln('Наименование,Конструкция 1');
    buffer.writeln('Количество,1');
    buffer.writeln('Размер,${totalWidth.toStringAsFixed(0)} * ${totalStructureHeight.toStringAsFixed(0)} (${mainHeight.toStringAsFixed(0)}+${legHeight.toStringAsFixed(0)})${sidePanelWidth > 0 ? " * ${sidePanelWidth.toStringAsFixed(0)}" : ""}');
    buffer.writeln('Площадь,${constructionArea.toStringAsFixed(2).replaceAll('.', ',')}');
    buffer.writeln('Цвет ДСП,Холодный серый');
    buffer.writeln('Цвет профиля,Анод');
    buffer.writeln('Цвет фурнитуры,Серый');
    buffer.writeln();
    buffer.writeln();
    
    // Лист 2: Профили обрамления
    buffer.writeln('Framing Profiles');
    buffer.writeln('Panel ID,Profile Side,Profile Type,Length (mm)');
    
    final profileTypeNames = <ProfileType, String>{
      ProfileType.wideU: 'Профиль П широкий',
      ProfileType.narrowU: 'Профиль П узкий',
      ProfileType.frame: 'Профиль рамы',
    };
    
    for (final panel in panels) {
      for (final entry in panel.framingProfiles.entries) {
        final profile = entry.value;
        if (profile.enabled) {
          buffer.writeln(
            '${panel.id},${entry.key.name},${profileTypeNames[profile.profileType]},${profile.length.toStringAsFixed(0)}'
          );
        }
      }
    }
    buffer.writeln();
    buffer.writeln();
    
    // Лист 3: Размеры панелей
    buffer.writeln('Panel Dimensions');
    buffer.writeln('Panel ID,Type,Width (mm),Height (mm)');
    
    final panelTypeNames = <PanelType, String>{
      PanelType.facade: 'Facade',
      PanelType.leaf: 'Leaf',
      PanelType.side: 'Side Panel',
    };
    
    for (final panel in panels) {
      buffer.writeln(
        '${panel.id},${panelTypeNames[panel.type]},${panel.width.toStringAsFixed(0)},${panel.height.toStringAsFixed(0)}'
      );
    }
    buffer.writeln();
    buffer.writeln();
    
    // Лист 4: Фурнитура
    buffer.writeln('Hardware');
    buffer.writeln('Panel ID,Item,Quantity');
    
    for (final panel in panels) {
      if (panel.type == PanelType.leaf) {
        if (panel.hinges != null && panel.hinges! > 0) {
          buffer.writeln('${panel.id},Hinge,${panel.hinges}');
        }
        if (panel.lock == true) {
          buffer.writeln('${panel.id},Handle,1');
          buffer.writeln('${panel.id},Latch,1');
        }
      }
      if (panel.legs != null && panel.legs! > 0) {
        buffer.writeln('${panel.id},Legs,${panel.legs}');
      }
    }
    
    // Возвращаем как bytes (для простоты UTF-8 encoded)
    // В реальной реализации нужно использовать библиотеку excel для создания .xlsx
    return utf8Encode(buffer.toString());
  }
  
  Uint8List utf8Encode(String str) {
    return Uint8List.fromList(str.codeUnits);
  }
}
