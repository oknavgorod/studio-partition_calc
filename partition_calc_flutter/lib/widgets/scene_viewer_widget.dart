import 'dart:convert';
import 'dart:typed_data';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:webview_flutter/webview_flutter.dart';
import '../models/panel_types.dart';

/// Результат экспорта PNG
class PngExportResult {
  final Uint8List data;
  PngExportResult(this.data);
}

/// Результат экспорта GLTF
class GltfExportResult {
  final Uint8List data;
  final bool isBinary;
  GltfExportResult(this.data, this.isBinary);
}

/// Виджет для просмотра 3D сцены через WebView с Three.js
class SceneViewerWidget extends StatefulWidget {
  final List<Panel> panels;
  final String? selectedPanelId;
  final Function(String?) onPanelSelect;

  const SceneViewerWidget({
    super.key,
    required this.panels,
    required this.selectedPanelId,
    required this.onPanelSelect,
  });

  @override
  State<SceneViewerWidget> createState() => _SceneViewerWidgetState();
}

class _SceneViewerWidgetState extends State<SceneViewerWidget> {
  late WebViewController _controller;
  bool _isReady = false;
  bool _isFontLoaded = false;

  @override
  void initState() {
    super.initState();
    _initWebView();
  }

  void _initWebView() {
    _controller = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setBackgroundColor(const Color(0x00000000))
      ..setNavigationDelegate(
        NavigationDelegate(
          onProgress: (int progress) {
            debugPrint('WebView загрузка: $progress%');
          },
          onPageStarted: (String url) {},
          onPageFinished: (String url) {
            debugPrint('WebView страница загружена: $url');
          },
          onHttpError: (HttpResponseError error) {
            debugPrint('HTTP ошибка: ${error.errorCode}');
          },
          onWebResourceError: (WebResourceError error) {
            debugPrint('Ошибка ресурса: ${error.description}');
          },
        ),
      )
      ..addJavaScriptChannel(
        'FlutterChannel',
        onMessageReceived: (JavaScriptMessage message) {
          _handleMessage(message.message);
        },
      )
      ..loadRequest(Uri.parse('assets/three_scene.html'));
  }

  void _handleMessage(String messageJson) {
    try {
      final Map<String, dynamic> message = jsonDecode(messageJson);
      final String type = message['type'] ?? '';

      switch (type) {
        case 'ready':
          setState(() {
            _isReady = true;
          });
          debugPrint('Three.js сцена готова');
          _sendPanelsToJs();
          break;

        case 'fontLoaded':
          setState(() {
            _isFontLoaded = true;
          });
          debugPrint('Шрифт загружен');
          _sendPanelsToJs();
          break;

        case 'panelSelected':
          final String? panelId = message['panelId'];
          widget.onPanelSelect(panelId);
          break;

        case 'pngExported':
          // Обработка экспорта PNG будет в главном виджете
          break;

        case 'gltfExported':
          // Обработка экспорта GLTF будет в главном виджете
          break;
      }
    } catch (e) {
      debugPrint('Ошибка обработки сообщения: $e');
    }
  }

  void _sendPanelsToJs() {
    if (!_isReady || !_isFontLoaded) return;

    final panelsJson = jsonEncode(widget.panels.map((p) => p.toJson()).toList());
    _controller.runJavaScript('''
      window.postMessage({
        type: 'updatePanels',
        panels: $panelsJson,
        selectedPanelId: '${widget.selectedPanelId ?? ''}'
      }, '*');
    ''');
  }

  @override
  void didUpdateWidget(SceneViewerWidget oldWidget) {
    super.didUpdateWidget(oldWidget);
    
    // Отправляем обновления только если данные изменились
    if (oldWidget.panels != widget.panels || 
        oldWidget.selectedPanelId != widget.selectedPanelId) {
      _sendPanelsToJs();
    }
  }

  /// Экспорт сцены в PNG
  Future<Uint8List?> exportToPng() async {
    final completer = Completer<Uint8List?>();
    
    final channel = JavaScriptChannel(
      name: 'PngExportChannel',
      onMessageReceived: (JavaScriptMessage message) {
        try {
          final Map<String, dynamic> msg = jsonDecode(message.message);
          if (msg['type'] == 'pngData') {
            final String dataUrl = msg['dataUrl'];
            // Удаляем префикс data:image/png;base64,
            final base64Data = dataUrl.split(',').last;
            final bytes = base64Decode(base64Data);
            completer.complete(bytes);
          }
        } catch (e) {
          completer.complete(null);
        }
      },
    );
    
    _controller.addJavaScriptChannel(channel);
    
    _controller.runJavaScript('''
      window.addEventListener('message', function(event) {
        if (event.data && event.data.type === 'pngExported') {
          FlutterChannel.postMessage(JSON.stringify({
            type: 'pngData',
            dataUrl: event.data.dataUrl
          }));
        }
      });
      window.postMessage({ type: 'exportPng' }, '*');
    ''');

    // Таймаут на случай ошибки
    Future.delayed(const Duration(seconds: 5), () {
      if (!completer.isCompleted) {
        completer.complete(null);
      }
    });

    return completer.future;
  }

  /// Экспорт сцены в GLTF
  Future<Uint8List?> exportToGltf() async {
    final completer = Completer<Uint8List?>();
    
    _controller.runJavaScript('''
      window.addEventListener('message', function(event) {
        if (event.data && event.data.type === 'gltfExported') {
          // Для web нужно передать данные обратно во Flutter
          console.log('GLTF exported:', event.data.binary ? 'binary' : 'text');
        }
      });
      window.postMessage({ type: 'exportGltf' }, '*');
    ''');

    // В текущей реализации экспорт GLTF требует дополнительной обработки
    // для передачи бинарных данных из WebView во Flutter
    completer.complete(null);
    return completer.future;
  }

  @override
  Widget build(BuildContext context) {
    return WebViewWidget(controller: _controller);
  }

  @override
  void dispose() {
    _controller.removeJavaScriptChannel('FlutterChannel');
    super.dispose();
  }
}
