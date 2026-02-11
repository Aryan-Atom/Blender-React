import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  Move,
  RotateCw,
  Box,
  Upload,
  Download,
  Trash2,
  Copy,
  Eye,
  EyeOff,
  Grid3x3,
  Maximize2,
  ZoomIn,
  ZoomOut,
  Layers,
  Settings,
  MousePointer,
  Edit3,
  Hexagon,
  Minus,
  CircleDot,
} from "lucide-react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader";
import { TransformControls } from "three/examples/jsm/controls/TransformControls";

export default function BlenderWebEditor() {
  const mountRef = useRef(null);
  const sceneRef = useRef(null);
  const cameraRef = useRef(null);
  const rendererRef = useRef(null);
  const controlsRef = useRef(null);
  const transformControlsRef = useRef(null);
  const animationFrameRef = useRef(null);
  const objectsRef = useRef([]);
  const selectedObjectRef = useRef(null);
  const raycasterRef = useRef(new THREE.Raycaster());

  // Edit mode helpers
  const vertexHelpersRef = useRef(null);
  const edgeHelpersRef = useRef(null);
  const faceHelpersRef = useRef(null);
  const selectedVerticesRef = useRef(new Set());
  const selectedEdgesRef = useRef(new Set());
  const selectedFacesRef = useRef(new Set());
  const editMeshRef = useRef(null);
  const interactionModeRef = useRef("object");
  const editModeRef = useRef("vertex");

  const [objects, setObjects] = useState([]);
  const [selectedObject, setSelectedObject] = useState(null);
  const [transformMode, setTransformMode] = useState("translate");
  const [showGrid, setShowGrid] = useState(true);
  const [isAddMenuOpen, setIsAddMenuOpen] = useState(false);

  // Edit mode states
  const [interactionMode, setInteractionMode] = useState("object"); // "object" | "edit"
  const [editMode, setEditMode] = useState("vertex"); // "vertex" | "edge" | "face"
  const [selectedVertices, setSelectedVertices] = useState([]);
  const [selectedEdges, setSelectedEdges] = useState([]);
  const [selectedFaces, setSelectedFaces] = useState([]);

  const [objectProperties, setObjectProperties] = useState({
    position: { x: 0, y: 0, z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1 },
  });
  const [materialProperties, setMaterialProperties] = useState({
    color: "#6366f1",
    metalness: 0.3,
    roughness: 0.4,
  });

  // Keep refs in sync with state
  useEffect(() => {
    objectsRef.current = objects;
  }, [objects]);

  useEffect(() => {
    selectedObjectRef.current = selectedObject;
  }, [selectedObject]);

  useEffect(() => {
    interactionModeRef.current = interactionMode;
  }, [interactionMode]);

  useEffect(() => {
    editModeRef.current = editMode;
  }, [editMode]);

  const getSelectableRoot = useCallback((object) => {
    if (!object) return null;
    const ids = new Set(objectsRef.current.map((o) => o.id));
    let current = object;
    while (current && current.parent) {
      if (ids.has(current.uuid)) return current;
      if (current.parent === sceneRef.current) break;
      current = current.parent;
    }
    return object;
  }, []);

  // Create vertex points for edit mode
  const createVertexHelpers = useCallback((mesh) => {
    if (!mesh || !mesh.geometry) return null;

    const geometry = mesh.geometry;
    const positions = geometry.attributes.position;

    const pointsGeometry = new THREE.BufferGeometry();
    const vertices = [];
    const colors = [];

    for (let i = 0; i < positions.count; i++) {
      vertices.push(positions.getX(i), positions.getY(i), positions.getZ(i));
      colors.push(0, 1, 0); // Green color
    }

    pointsGeometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(vertices, 3),
    );
    pointsGeometry.setAttribute(
      "color",
      new THREE.Float32BufferAttribute(colors, 3),
    );

    const pointsMaterial = new THREE.PointsMaterial({
      size: 8,
      sizeAttenuation: false,
      vertexColors: true,
      depthTest: false,
      depthWrite: false,
    });

    const points = new THREE.Points(pointsGeometry, pointsMaterial);
    points.renderOrder = 999;
    points.name = "vertexHelper";
    return points;
  }, []);

  // Create edge lines for edit mode
  const createEdgeHelpers = useCallback((mesh) => {
    if (!mesh || !mesh.geometry) return null;

    const edgesGeometry = new THREE.EdgesGeometry(mesh.geometry, 1);
    const edgesMaterial = new THREE.LineBasicMaterial({
      color: 0x00aaff,
      linewidth: 2,
      depthTest: false,
      depthWrite: false,
    });

    const edges = new THREE.LineSegments(edgesGeometry, edgesMaterial);
    edges.renderOrder = 998;
    edges.name = "edgeHelper";
    return edges;
  }, []);

  // Create face helpers for edit mode
  const createFaceHelpers = useCallback((mesh) => {
    if (!mesh || !mesh.geometry) return null;

    const geometry = mesh.geometry;
    const positions = geometry.attributes.position;
    const indices = geometry.index;

    const faceCenters = [];
    const colors = [];

    if (indices) {
      for (let i = 0; i < indices.count; i += 3) {
        const a = indices.getX(i);
        const b = indices.getX(i + 1);
        const c = indices.getX(i + 2);

        const centerX =
          (positions.getX(a) + positions.getX(b) + positions.getX(c)) / 3;
        const centerY =
          (positions.getY(a) + positions.getY(b) + positions.getY(c)) / 3;
        const centerZ =
          (positions.getZ(a) + positions.getZ(b) + positions.getZ(c)) / 3;

        faceCenters.push(centerX, centerY, centerZ);
        colors.push(1, 0.4, 0); // Orange color
      }
    } else {
      for (let i = 0; i < positions.count; i += 3) {
        const centerX =
          (positions.getX(i) + positions.getX(i + 1) + positions.getX(i + 2)) /
          3;
        const centerY =
          (positions.getY(i) + positions.getY(i + 1) + positions.getY(i + 2)) /
          3;
        const centerZ =
          (positions.getZ(i) + positions.getZ(i + 1) + positions.getZ(i + 2)) /
          3;

        faceCenters.push(centerX, centerY, centerZ);
        colors.push(1, 0.4, 0); // Orange color
      }
    }

    const pointsGeometry = new THREE.BufferGeometry();
    pointsGeometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(faceCenters, 3),
    );
    pointsGeometry.setAttribute(
      "color",
      new THREE.Float32BufferAttribute(colors, 3),
    );

    const pointsMaterial = new THREE.PointsMaterial({
      size: 10,
      sizeAttenuation: false,
      vertexColors: true,
      depthTest: false,
      depthWrite: false,
    });

    const points = new THREE.Points(pointsGeometry, pointsMaterial);
    points.renderOrder = 999;
    points.name = "faceHelper";
    return points;
  }, []);

  // Clear edit mode helpers
  const clearEditHelpers = useCallback(() => {
    if (vertexHelpersRef.current && sceneRef.current) {
      sceneRef.current.remove(vertexHelpersRef.current);
      vertexHelpersRef.current.geometry?.dispose();
      vertexHelpersRef.current.material?.dispose();
      vertexHelpersRef.current = null;
    }
    if (edgeHelpersRef.current && sceneRef.current) {
      sceneRef.current.remove(edgeHelpersRef.current);
      edgeHelpersRef.current.geometry?.dispose();
      edgeHelpersRef.current.material?.dispose();
      edgeHelpersRef.current = null;
    }
    if (faceHelpersRef.current && sceneRef.current) {
      sceneRef.current.remove(faceHelpersRef.current);
      faceHelpersRef.current.geometry?.dispose();
      faceHelpersRef.current.material?.dispose();
      faceHelpersRef.current = null;
    }
    selectedVerticesRef.current.clear();
    selectedEdgesRef.current.clear();
    selectedFacesRef.current.clear();
    setSelectedVertices([]);
    setSelectedEdges([]);
    setSelectedFaces([]);
  }, []);

  // Update vertex highlights
  const updateVertexHighlights = useCallback(() => {
    if (!vertexHelpersRef.current) return;

    const geometry = vertexHelpersRef.current.geometry;
    const positions = geometry.attributes.position;
    const colors = geometry.attributes.color;

    for (let i = 0; i < positions.count; i++) {
      if (selectedVerticesRef.current.has(i)) {
        colors.setXYZ(i, 1, 0.5, 0); // Orange for selected
      } else {
        colors.setXYZ(i, 0, 1, 0); // Green for unselected
      }
    }

    colors.needsUpdate = true;
  }, []);

  // Update face highlights
  const updateFaceHighlights = useCallback(() => {
    if (!faceHelpersRef.current) return;

    const geometry = faceHelpersRef.current.geometry;
    const positions = geometry.attributes.position;
    const colors = geometry.attributes.color;

    for (let i = 0; i < positions.count; i++) {
      if (selectedFacesRef.current.has(i)) {
        colors.setXYZ(i, 1, 1, 0); // Yellow for selected
      } else {
        colors.setXYZ(i, 1, 0.4, 0); // Orange for unselected
      }
    }

    colors.needsUpdate = true;
  }, []);

  // Setup edit mode for selected mesh
  const setupEditMode = useCallback(
    (mesh) => {
      clearEditHelpers();

      if (!mesh || !mesh.isMesh) return;

      editMeshRef.current = mesh;

      // Create all helpers
      const vertexHelper = createVertexHelpers(mesh);
      const edgeHelper = createEdgeHelpers(mesh);
      const faceHelper = createFaceHelpers(mesh);

      if (vertexHelper) {
        vertexHelper.position.copy(mesh.position);
        vertexHelper.rotation.copy(mesh.rotation);
        vertexHelper.scale.copy(mesh.scale);
        vertexHelpersRef.current = vertexHelper;
        sceneRef.current.add(vertexHelper);
      }

      if (edgeHelper) {
        edgeHelper.position.copy(mesh.position);
        edgeHelper.rotation.copy(mesh.rotation);
        edgeHelper.scale.copy(mesh.scale);
        edgeHelpersRef.current = edgeHelper;
        sceneRef.current.add(edgeHelper);
      }

      if (faceHelper) {
        faceHelper.position.copy(mesh.position);
        faceHelper.rotation.copy(mesh.rotation);
        faceHelper.scale.copy(mesh.scale);
        faceHelpersRef.current = faceHelper;
        sceneRef.current.add(faceHelper);
      }

      // Set initial visibility based on current edit mode
      updateEditHelperVisibility();
    },
    [
      createVertexHelpers,
      createEdgeHelpers,
      createFaceHelpers,
      clearEditHelpers,
    ],
  );

  // Update helper visibility based on edit mode
  const updateEditHelperVisibility = useCallback(() => {
    const isEdit = interactionModeRef.current === "edit";
    const mode = editModeRef.current;

    if (vertexHelpersRef.current) {
      vertexHelpersRef.current.visible = isEdit && mode === "vertex";
    }
    if (edgeHelpersRef.current) {
      edgeHelpersRef.current.visible = isEdit && mode === "edge";
    }
    if (faceHelpersRef.current) {
      faceHelpersRef.current.visible = isEdit && mode === "face";
    }
  }, []);

  useEffect(() => {
    updateEditHelperVisibility();
  }, [editMode, interactionMode, updateEditHelperVisibility]);

  // Handle selection in edit mode
  const handleEditModeSelection = useCallback(
    (mouse, addToSelection) => {
      const camera = cameraRef.current;
      const raycaster = raycasterRef.current;
      const currentEditMode = editModeRef.current;

      raycaster.setFromCamera(mouse, camera);
      raycaster.params.Points.threshold = 0.15;

      if (currentEditMode === "vertex" && vertexHelpersRef.current) {
        const intersects = raycaster.intersectObject(vertexHelpersRef.current);

        if (intersects.length > 0) {
          const index = intersects[0].index;

          if (!addToSelection) {
            selectedVerticesRef.current.clear();
          }

          if (selectedVerticesRef.current.has(index)) {
            selectedVerticesRef.current.delete(index);
          } else {
            selectedVerticesRef.current.add(index);
          }

          setSelectedVertices([...selectedVerticesRef.current]);
          updateVertexHighlights();
        } else if (!addToSelection) {
          selectedVerticesRef.current.clear();
          setSelectedVertices([]);
          updateVertexHighlights();
        }
      } else if (currentEditMode === "face" && faceHelpersRef.current) {
        const intersects = raycaster.intersectObject(faceHelpersRef.current);

        if (intersects.length > 0) {
          const index = intersects[0].index;

          if (!addToSelection) {
            selectedFacesRef.current.clear();
          }

          if (selectedFacesRef.current.has(index)) {
            selectedFacesRef.current.delete(index);
          } else {
            selectedFacesRef.current.add(index);
          }

          setSelectedFaces([...selectedFacesRef.current]);
          updateFaceHighlights();
        } else if (!addToSelection) {
          selectedFacesRef.current.clear();
          setSelectedFaces([]);
          updateFaceHighlights();
        }
      } else if (currentEditMode === "edge" && editMeshRef.current) {
        // For edges, raycast against the mesh and select connected edges
        const intersects = raycaster.intersectObject(editMeshRef.current);

        if (intersects.length > 0) {
          const faceIndex = intersects[0].faceIndex;
          if (faceIndex !== undefined) {
            if (!addToSelection) {
              selectedEdgesRef.current.clear();
            }

            if (selectedEdgesRef.current.has(faceIndex)) {
              selectedEdgesRef.current.delete(faceIndex);
            } else {
              selectedEdgesRef.current.add(faceIndex);
            }

            setSelectedEdges([...selectedEdgesRef.current]);
          }
        } else if (!addToSelection) {
          selectedEdgesRef.current.clear();
          setSelectedEdges([]);
        }
      }
    },
    [updateVertexHighlights, updateFaceHighlights],
  );

  // Move selected vertices
  const moveSelectedVertices = useCallback(
    (axis, amount) => {
      if (!editMeshRef.current || selectedVerticesRef.current.size === 0)
        return;

      const geometry = editMeshRef.current.geometry;
      const positions = geometry.attributes.position;

      selectedVerticesRef.current.forEach((index) => {
        if (axis === "x") positions.setX(index, positions.getX(index) + amount);
        if (axis === "y") positions.setY(index, positions.getY(index) + amount);
        if (axis === "z") positions.setZ(index, positions.getZ(index) + amount);
      });

      positions.needsUpdate = true;
      geometry.computeVertexNormals();
      geometry.computeBoundingSphere();

      // Update vertex helpers
      if (vertexHelpersRef.current) {
        const helperPositions =
          vertexHelpersRef.current.geometry.attributes.position;
        selectedVerticesRef.current.forEach((index) => {
          helperPositions.setX(index, positions.getX(index));
          helperPositions.setY(index, positions.getY(index));
          helperPositions.setZ(index, positions.getZ(index));
        });
        helperPositions.needsUpdate = true;
      }

      // Recreate face helpers since face centers changed
      if (faceHelpersRef.current) {
        sceneRef.current.remove(faceHelpersRef.current);
        faceHelpersRef.current.geometry?.dispose();
        faceHelpersRef.current.material?.dispose();

        const newFaceHelper = createFaceHelpers(editMeshRef.current);
        if (newFaceHelper) {
          newFaceHelper.position.copy(editMeshRef.current.position);
          newFaceHelper.rotation.copy(editMeshRef.current.rotation);
          newFaceHelper.scale.copy(editMeshRef.current.scale);
          newFaceHelper.visible = editModeRef.current === "face";
          faceHelpersRef.current = newFaceHelper;
          sceneRef.current.add(newFaceHelper);
        }
      }
    },
    [createFaceHelpers],
  );

  // Scale selected vertices
  const scaleSelectedVertices = useCallback((factor) => {
    if (!editMeshRef.current || selectedVerticesRef.current.size === 0) return;

    const geometry = editMeshRef.current.geometry;
    const positions = geometry.attributes.position;

    // Calculate center of selected vertices
    let centerX = 0,
      centerY = 0,
      centerZ = 0;
    selectedVerticesRef.current.forEach((index) => {
      centerX += positions.getX(index);
      centerY += positions.getY(index);
      centerZ += positions.getZ(index);
    });
    const count = selectedVerticesRef.current.size;
    centerX /= count;
    centerY /= count;
    centerZ /= count;

    // Scale from center
    selectedVerticesRef.current.forEach((index) => {
      const x = (positions.getX(index) - centerX) * factor + centerX;
      const y = (positions.getY(index) - centerY) * factor + centerY;
      const z = (positions.getZ(index) - centerZ) * factor + centerZ;
      positions.setXYZ(index, x, y, z);
    });

    positions.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();

    // Update vertex helpers
    if (vertexHelpersRef.current) {
      const helperPositions =
        vertexHelpersRef.current.geometry.attributes.position;
      selectedVerticesRef.current.forEach((index) => {
        helperPositions.setX(index, positions.getX(index));
        helperPositions.setY(index, positions.getY(index));
        helperPositions.setZ(index, positions.getZ(index));
      });
      helperPositions.needsUpdate = true;
    }
  }, []);

  // Extrude selected faces
  const extrudeSelectedFaces = useCallback(
    (amount) => {
      if (!editMeshRef.current || selectedFacesRef.current.size === 0) return;

      const geometry = editMeshRef.current.geometry;
      const positions = geometry.attributes.position;
      const normals = geometry.attributes.normal;
      const indices = geometry.index;

      if (!indices || !normals) return;

      // Get vertices of selected faces and move them along their normals
      const movedVertices = new Set();

      selectedFacesRef.current.forEach((faceIndex) => {
        const i = faceIndex * 3;
        if (i + 2 < indices.count) {
          const a = indices.getX(i);
          const b = indices.getX(i + 1);
          const c = indices.getX(i + 2);

          [a, b, c].forEach((vertIndex) => {
            if (!movedVertices.has(vertIndex)) {
              movedVertices.add(vertIndex);

              const nx = normals.getX(vertIndex);
              const ny = normals.getY(vertIndex);
              const nz = normals.getZ(vertIndex);

              positions.setX(
                vertIndex,
                positions.getX(vertIndex) + nx * amount,
              );
              positions.setY(
                vertIndex,
                positions.getY(vertIndex) + ny * amount,
              );
              positions.setZ(
                vertIndex,
                positions.getZ(vertIndex) + nz * amount,
              );
            }
          });
        }
      });

      positions.needsUpdate = true;
      geometry.computeVertexNormals();
      geometry.computeBoundingSphere();

      // Refresh edit helpers
      setupEditMode(editMeshRef.current);
    },
    [setupEditMode],
  );

  const updateObjectProperties = useCallback((object) => {
    if (!object) return;
    setObjectProperties({
      position: {
        x: parseFloat(object.position.x.toFixed(3)),
        y: parseFloat(object.position.y.toFixed(3)),
        z: parseFloat(object.position.z.toFixed(3)),
      },
      rotation: {
        x: parseFloat(((object.rotation.x * 180) / Math.PI).toFixed(2)),
        y: parseFloat(((object.rotation.y * 180) / Math.PI).toFixed(2)),
        z: parseFloat(((object.rotation.z * 180) / Math.PI).toFixed(2)),
      },
      scale: {
        x: parseFloat(object.scale.x.toFixed(3)),
        y: parseFloat(object.scale.y.toFixed(3)),
        z: parseFloat(object.scale.z.toFixed(3)),
      },
    });
  }, []);

  const selectObject = useCallback(
    (object) => {
      setSelectedObject(object);

      if (interactionModeRef.current === "object") {
        transformControlsRef.current.enabled = true;
        transformControlsRef.current.visible = true;
        transformControlsRef.current.attach(object);
      }

      updateObjectProperties(object);

      // Update material UI when selecting meshes
      if (object?.isMesh) {
        const material = Array.isArray(object.material)
          ? object.material[0]
          : object.material;
        if (material?.color) {
          setMaterialProperties({
            color: `#${material.color.getHexString()}`,
            metalness:
              typeof material.metalness === "number" ? material.metalness : 0,
            roughness:
              typeof material.roughness === "number" ? material.roughness : 1,
          });
        }
      }
    },
    [updateObjectProperties],
  );

  // Initialize Three.js scene
  useEffect(() => {
    if (!mountRef.current) return;

    // Scene setup
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x1a1a1a);
    sceneRef.current = scene;

    // Camera setup
    const camera = new THREE.PerspectiveCamera(
      50,
      mountRef.current.clientWidth / mountRef.current.clientHeight,
      0.1,
      1000,
    );
    camera.position.set(5, 5, 5);
    cameraRef.current = camera;

    // Renderer setup
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(
      mountRef.current.clientWidth,
      mountRef.current.clientHeight,
    );
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    mountRef.current.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // Orbit controls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controlsRef.current = controls;

    // Transform controls
    const transformControls = new TransformControls(
      camera,
      renderer.domElement,
    );
    transformControls.enabled = false;
    transformControls.visible = false;
    transformControls.addEventListener("dragging-changed", (event) => {
      controls.enabled = !event.value;
    });
    transformControls.addEventListener("objectChange", () => {
      const obj = transformControls.object;
      if (obj) {
        setObjectProperties({
          position: {
            x: parseFloat(obj.position.x.toFixed(3)),
            y: parseFloat(obj.position.y.toFixed(3)),
            z: parseFloat(obj.position.z.toFixed(3)),
          },
          rotation: {
            x: parseFloat(((obj.rotation.x * 180) / Math.PI).toFixed(2)),
            y: parseFloat(((obj.rotation.y * 180) / Math.PI).toFixed(2)),
            z: parseFloat(((obj.rotation.z * 180) / Math.PI).toFixed(2)),
          },
          scale: {
            x: parseFloat(obj.scale.x.toFixed(3)),
            y: parseFloat(obj.scale.y.toFixed(3)),
            z: parseFloat(obj.scale.z.toFixed(3)),
          },
        });

        // Sync edit helpers with object transform if in edit mode
        if (editMeshRef.current === obj) {
          [vertexHelpersRef, edgeHelpersRef, faceHelpersRef].forEach((ref) => {
            if (ref.current) {
              ref.current.position.copy(obj.position);
              ref.current.rotation.copy(obj.rotation);
              ref.current.scale.copy(obj.scale);
            }
          });
        }
      }
    });
    scene.add(transformControls);
    transformControlsRef.current = transformControls;

    // Grid
    const gridHelper = new THREE.GridHelper(20, 20, 0x444444, 0x222222);
    gridHelper.name = "grid";
    scene.add(gridHelper);

    // Axis helper
    const axesHelper = new THREE.AxesHelper(5);
    axesHelper.name = "axes";
    scene.add(axesHelper);

    // Lights
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.5);
    ambientLight.name = "ambientLight";
    scene.add(ambientLight);

    const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8);
    directionalLight.position.set(5, 10, 5);
    directionalLight.castShadow = true;
    directionalLight.shadow.mapSize.width = 2048;
    directionalLight.shadow.mapSize.height = 2048;
    directionalLight.name = "mainLight";
    scene.add(directionalLight);

    // Add default cube
    const geometry = new THREE.BoxGeometry(1, 1, 1, 2, 2, 2);
    const material = new THREE.MeshStandardMaterial({ color: 0x6366f1 });
    const cube = new THREE.Mesh(geometry, material);
    cube.castShadow = true;
    cube.receiveShadow = true;
    cube.name = "Cube";
    scene.add(cube);

    setObjects([
      {
        id: cube.uuid,
        name: "Cube",
        type: "mesh",
        visible: true,
        object: cube,
      },
    ]);

    // Animation loop
    const animate = () => {
      animationFrameRef.current = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    // Handle window resize
    const handleResize = () => {
      if (!mountRef.current) return;
      camera.aspect =
        mountRef.current.clientWidth / mountRef.current.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(
        mountRef.current.clientWidth,
        mountRef.current.clientHeight,
      );
    };
    window.addEventListener("resize", handleResize);

    // Mouse interaction for object selection
    const raycaster = raycasterRef.current;
    const mouse = new THREE.Vector2();

    const onPointerDown = (event) => {
      // Ignore if dragging transform controls
      if (transformControlsRef.current?.dragging) return;

      const rect = renderer.domElement.getBoundingClientRect();
      mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

      // Edit mode selection
      if (interactionModeRef.current === "edit" && editMeshRef.current) {
        handleEditModeSelection(mouse, event.shiftKey);
        return;
      }

      // Object mode selection
      raycaster.setFromCamera(mouse, camera);
      const candidates = [];
      scene.traverse((obj) => {
        if (
          obj.isMesh &&
          !obj.name.includes("helper") &&
          !obj.name.includes("Helper")
        ) {
          candidates.push(obj);
        }
      });
      const intersects = raycaster.intersectObjects(candidates, true);

      if (intersects.length === 0) {
        transformControlsRef.current.detach();
        transformControlsRef.current.enabled = false;
        transformControlsRef.current.visible = false;
        setSelectedObject(null);
        return;
      }

      const hit = intersects[0].object;
      const ids = new Set(objectsRef.current.map((o) => o.id));
      let current = hit;
      while (current && current.parent) {
        if (ids.has(current.uuid)) break;
        if (current.parent === scene) break;
        current = current.parent;
      }

      setSelectedObject(current);
      transformControlsRef.current.enabled = true;
      transformControlsRef.current.visible = true;
      transformControlsRef.current.attach(current);

      // Update properties
      setObjectProperties({
        position: {
          x: parseFloat(current.position.x.toFixed(3)),
          y: parseFloat(current.position.y.toFixed(3)),
          z: parseFloat(current.position.z.toFixed(3)),
        },
        rotation: {
          x: parseFloat(((current.rotation.x * 180) / Math.PI).toFixed(2)),
          y: parseFloat(((current.rotation.y * 180) / Math.PI).toFixed(2)),
          z: parseFloat(((current.rotation.z * 180) / Math.PI).toFixed(2)),
        },
        scale: {
          x: parseFloat(current.scale.x.toFixed(3)),
          y: parseFloat(current.scale.y.toFixed(3)),
          z: parseFloat(current.scale.z.toFixed(3)),
        },
      });

      // Update material properties
      if (current?.isMesh) {
        const mat = Array.isArray(current.material)
          ? current.material[0]
          : current.material;
        if (mat?.color) {
          setMaterialProperties({
            color: `#${mat.color.getHexString()}`,
            metalness: typeof mat.metalness === "number" ? mat.metalness : 0,
            roughness: typeof mat.roughness === "number" ? mat.roughness : 1,
          });
        }
      }
    };

    renderer.domElement.addEventListener("pointerdown", onPointerDown, true);

    return () => {
      window.removeEventListener("resize", handleResize);
      renderer.domElement.removeEventListener(
        "pointerdown",
        onPointerDown,
        true,
      );
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
      mountRef.current?.removeChild(renderer.domElement);
      renderer.dispose();
    };
  }, [handleEditModeSelection]);

  // Handle entering/exiting edit mode
  useEffect(() => {
    if (interactionMode === "edit" && selectedObject?.isMesh) {
      setupEditMode(selectedObject);
      // Hide transform controls in edit mode
      if (transformControlsRef.current) {
        transformControlsRef.current.detach();
        transformControlsRef.current.visible = false;
        transformControlsRef.current.enabled = false;
      }
    } else if (interactionMode === "object") {
      clearEditHelpers();
      editMeshRef.current = null;
      // Re-enable transform controls if we have a selection
      if (selectedObject && transformControlsRef.current) {
        transformControlsRef.current.enabled = true;
        transformControlsRef.current.visible = true;
        transformControlsRef.current.attach(selectedObject);
      }
    }
  }, [interactionMode, selectedObject, setupEditMode, clearEditHelpers]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e) => {
      // Tab to toggle object/edit mode
      if (e.key === "Tab" && selectedObjectRef.current?.isMesh) {
        e.preventDefault();
        setInteractionMode((prev) => (prev === "object" ? "edit" : "object"));
        return;
      }

      // Transform mode shortcuts (only in object mode)
      if (interactionModeRef.current === "object") {
        if (e.key === "g" || e.key === "G") setTransformMode("translate");
        if (e.key === "r" || e.key === "R") setTransformMode("rotate");
        if (e.key === "s" || e.key === "S") setTransformMode("scale");
        if ((e.key === "x" || e.key === "X") && !e.ctrlKey) {
          // Delete selected
          if (selectedObjectRef.current) {
            sceneRef.current.remove(selectedObjectRef.current);
            setObjects((prev) =>
              prev.filter((obj) => obj.id !== selectedObjectRef.current.uuid),
            );
            transformControlsRef.current.detach();
            transformControlsRef.current.enabled = false;
            transformControlsRef.current.visible = false;
            setSelectedObject(null);
          }
        }

        // Duplicate shortcut
        if (
          (e.key === "d" || e.key === "D") &&
          e.shiftKey &&
          selectedObjectRef.current
        ) {
          const clone = selectedObjectRef.current.clone();
          clone.position.x += 1;
          if (clone.isMesh) {
            if (clone.material?.clone) clone.material = clone.material.clone();
            if (clone.geometry?.clone) clone.geometry = clone.geometry.clone();
          }
          sceneRef.current.add(clone);
          setObjects((prev) => [
            ...prev,
            {
              id: clone.uuid,
              name: clone.name + " Copy",
              type: "mesh",
              visible: true,
              object: clone,
            },
          ]);
        }
      }

      // Edit mode shortcuts
      if (interactionModeRef.current === "edit") {
        if (e.key === "1") setEditMode("vertex");
        if (e.key === "2") setEditMode("edge");
        if (e.key === "3") setEditMode("face");

        // Vertex manipulation
        if (
          editModeRef.current === "vertex" &&
          selectedVerticesRef.current.size > 0
        ) {
          const amount = e.shiftKey ? 0.5 : 0.1;
          if (e.key === "ArrowUp") {
            e.preventDefault();
            moveSelectedVertices("y", amount);
          }
          if (e.key === "ArrowDown") {
            e.preventDefault();
            moveSelectedVertices("y", -amount);
          }
          if (e.key === "ArrowLeft") {
            e.preventDefault();
            moveSelectedVertices("x", -amount);
          }
          if (e.key === "ArrowRight") {
            e.preventDefault();
            moveSelectedVertices("x", amount);
          }
          if (e.key === "PageUp") {
            e.preventDefault();
            moveSelectedVertices("z", amount);
          }
          if (e.key === "PageDown") {
            e.preventDefault();
            moveSelectedVertices("z", -amount);
          }
          if (e.key === "+" || e.key === "=") {
            e.preventDefault();
            scaleSelectedVertices(1.1);
          }
          if (e.key === "-" || e.key === "_") {
            e.preventDefault();
            scaleSelectedVertices(0.9);
          }
        }

        // Face extrusion
        if (
          editModeRef.current === "face" &&
          selectedFacesRef.current.size > 0
        ) {
          const amount = e.shiftKey ? 0.2 : 0.05;
          if (e.key === "e" || e.key === "E") {
            e.preventDefault();
            extrudeSelectedFaces(amount);
          }
        }

        // Select all (Ctrl+A)
        if (e.key === "a" && e.ctrlKey) {
          e.preventDefault();
          if (editModeRef.current === "vertex" && vertexHelpersRef.current) {
            const positions =
              vertexHelpersRef.current.geometry.attributes.position;
            selectedVerticesRef.current.clear();
            for (let i = 0; i < positions.count; i++) {
              selectedVerticesRef.current.add(i);
            }
            setSelectedVertices([...selectedVerticesRef.current]);
            updateVertexHighlights();
          } else if (editModeRef.current === "face" && faceHelpersRef.current) {
            const positions =
              faceHelpersRef.current.geometry.attributes.position;
            selectedFacesRef.current.clear();
            for (let i = 0; i < positions.count; i++) {
              selectedFacesRef.current.add(i);
            }
            setSelectedFaces([...selectedFacesRef.current]);
            updateFaceHighlights();
          }
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    moveSelectedVertices,
    scaleSelectedVertices,
    extrudeSelectedFaces,
    updateVertexHighlights,
    updateFaceHighlights,
  ]);

  const addPrimitive = (type) => {
    let geometry;

    switch (type) {
      case "cube":
        geometry = new THREE.BoxGeometry(1, 1, 1, 2, 2, 2);
        break;
      case "sphere":
        geometry = new THREE.SphereGeometry(0.5, 16, 16);
        break;
      case "cylinder":
        geometry = new THREE.CylinderGeometry(0.5, 0.5, 1, 16);
        break;
      case "plane":
        geometry = new THREE.PlaneGeometry(2, 2, 4, 4);
        break;
      case "torus":
        geometry = new THREE.TorusGeometry(0.5, 0.2, 12, 24);
        break;
      case "cone":
        geometry = new THREE.ConeGeometry(0.5, 1, 16);
        break;
      case "icosahedron":
        geometry = new THREE.IcosahedronGeometry(0.5, 1);
        break;
      default:
        return;
    }

    const material = new THREE.MeshStandardMaterial({
      color: Math.random() * 0xffffff,
      metalness: 0.3,
      roughness: 0.4,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = type.charAt(0).toUpperCase() + type.slice(1);
    mesh.position.set(0, 1, 0);

    sceneRef.current.add(mesh);
    setObjects((prev) => [
      ...prev,
      {
        id: mesh.uuid,
        name: mesh.name,
        type: "mesh",
        visible: true,
        object: mesh,
      },
    ]);

    setIsAddMenuOpen(false);
  };

  const loadFile = async (event) => {
    const file = event.target.files[0];
    if (!file) return;

    const extension = file.name.split(".").pop().toLowerCase();

    if (extension === "gltf" || extension === "glb") {
      const loader = new GLTFLoader();
      const url = URL.createObjectURL(file);

      loader.load(url, (gltf) => {
        const model = gltf.scene;
        model.name = file.name;

        const box = new THREE.Box3().setFromObject(model);
        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        const maxDim = Math.max(size.x, size.y, size.z);
        const scale = 2 / maxDim;

        model.position.sub(center);
        model.scale.multiplyScalar(scale);

        model.traverse((child) => {
          if (child.isMesh) {
            child.castShadow = true;
            child.receiveShadow = true;
          }
        });

        sceneRef.current.add(model);
        setObjects((prev) => [
          ...prev,
          {
            id: model.uuid,
            name: file.name,
            type: "model",
            visible: true,
            object: model,
          },
        ]);

        URL.revokeObjectURL(url);
      });
    }
  };

  const deleteSelected = () => {
    if (selectedObject && interactionModeRef.current === "object") {
      sceneRef.current.remove(selectedObject);
      setObjects((prev) =>
        prev.filter((obj) => obj.id !== selectedObject.uuid),
      );
      transformControlsRef.current.detach();
      transformControlsRef.current.enabled = false;
      transformControlsRef.current.visible = false;
      setSelectedObject(null);
    }
  };

  const duplicateSelected = () => {
    if (selectedObject) {
      const clone = selectedObject.clone();
      clone.position.x += 1;
      if (clone.isMesh) {
        if (clone.material?.clone) clone.material = clone.material.clone();
        if (clone.geometry?.clone) clone.geometry = clone.geometry.clone();
      }
      sceneRef.current.add(clone);
      setObjects((prev) => [
        ...prev,
        {
          id: clone.uuid,
          name: clone.name + " Copy",
          type: "mesh",
          visible: true,
          object: clone,
        },
      ]);
    }
  };

  useEffect(() => {
    const grid = sceneRef.current?.getObjectByName("grid");
    if (grid) grid.visible = showGrid;
  }, [showGrid]);

  const zoomIn = () => {
    const controls = controlsRef.current;
    if (!controls) return;
    controls.dollyIn(1.2);
    controls.update();
  };

  const zoomOut = () => {
    const controls = controlsRef.current;
    if (!controls) return;
    controls.dollyOut(1.2);
    controls.update();
  };

  const applyMaterialChange = (next) => {
    setMaterialProperties(next);
    const obj = selectedObjectRef.current;
    if (!obj?.isMesh) return;
    const material = Array.isArray(obj.material)
      ? obj.material[0]
      : obj.material;
    if (!material) return;
    if (material.color && typeof next.color === "string") {
      material.color.set(next.color);
    }
    if (typeof material.metalness === "number") {
      material.metalness = Number(next.metalness);
    }
    if (typeof material.roughness === "number") {
      material.roughness = Number(next.roughness);
    }
    material.needsUpdate = true;
  };

  useEffect(() => {
    const onWindowPointerDown = (e) => {
      const target = e.target;
      if (!(target instanceof HTMLElement)) return;
      if (target.closest("[data-add-menu='root']")) return;
      setIsAddMenuOpen(false);
    };
    window.addEventListener("pointerdown", onWindowPointerDown);
    return () => window.removeEventListener("pointerdown", onWindowPointerDown);
  }, []);

  const toggleObjectVisibility = (objectId) => {
    setObjects((prev) =>
      prev.map((obj) => {
        if (obj.id === objectId) {
          obj.object.visible = !obj.object.visible;
          return { ...obj, visible: !obj.visible };
        }
        return obj;
      }),
    );
  };

  const updatePropertyValue = (category, axis, value) => {
    if (!selectedObject) return;

    const numValue = parseFloat(value);
    if (isNaN(numValue)) return;

    if (category === "position") {
      selectedObject.position[axis] = numValue;
    } else if (category === "rotation") {
      selectedObject.rotation[axis] = (numValue * Math.PI) / 180;
    } else if (category === "scale") {
      selectedObject.scale[axis] = numValue;
    }

    updateObjectProperties(selectedObject);
  };

  useEffect(() => {
    if (transformControlsRef.current) {
      transformControlsRef.current.setMode(transformMode);
    }
  }, [transformMode]);

  // Enter/exit edit mode
  const enterEditMode = () => {
    if (selectedObject?.isMesh) {
      setInteractionMode("edit");
    }
  };

  const exitEditMode = () => {
    setInteractionMode("object");
  };

  return (
    <div className="w-full h-screen bg-zinc-950 text-zinc-100 flex flex-col overflow-hidden font-['JetBrains_Mono',monospace]">
      {/* Top Toolbar */}
      <div className="bg-zinc-900 border-b border-zinc-800 p-2 flex items-center gap-1 shadow-lg">
        <div className="flex items-center gap-1 px-2 border-r border-zinc-700">
          <button
            className="p-2 hover:bg-zinc-800 rounded transition-colors"
            title="File Menu"
          >
            <svg
              className="w-5 h-5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M4 6h16M4 12h16M4 18h16"
              />
            </svg>
          </button>
          <label
            className="p-2 hover:bg-zinc-800 rounded cursor-pointer transition-colors"
            title="Import"
          >
            <Upload className="w-5 h-5" />
            <input
              type="file"
              className="hidden"
              onChange={loadFile}
              accept=".gltf,.glb"
            />
          </label>
          <button
            className="p-2 hover:bg-zinc-800 rounded transition-colors"
            title="Export"
          >
            <Download className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Toggle */}
        <div className="flex items-center gap-1 px-2 border-r border-zinc-700">
          <button
            onClick={() => setInteractionMode("object")}
            className={`p-2 rounded transition-colors flex items-center gap-1 ${
              interactionMode === "object"
                ? "bg-blue-600 text-white"
                : "hover:bg-zinc-800"
            }`}
            title="Object Mode"
          >
            <MousePointer className="w-5 h-5" />
            <span className="text-xs hidden sm:inline">Object</span>
          </button>
          <button
            onClick={enterEditMode}
            disabled={!selectedObject?.isMesh}
            className={`p-2 rounded transition-colors flex items-center gap-1 ${
              interactionMode === "edit"
                ? "bg-orange-600 text-white"
                : "hover:bg-zinc-800"
            } ${!selectedObject?.isMesh ? "opacity-50 cursor-not-allowed" : ""}`}
            title="Edit Mode (Tab)"
          >
            <Edit3 className="w-5 h-5" />
            <span className="text-xs hidden sm:inline">Edit</span>
          </button>
        </div>

        {/* Edit Mode Sub-modes */}
        {interactionMode === "edit" && (
          <div className="flex items-center gap-1 px-2 border-r border-zinc-700">
            <button
              onClick={() => setEditMode("vertex")}
              className={`p-2 rounded transition-colors flex items-center gap-1 ${
                editMode === "vertex"
                  ? "bg-green-600 text-white"
                  : "hover:bg-zinc-800"
              }`}
              title="Vertex Mode (1)"
            >
              <CircleDot className="w-5 h-5" />
              <span className="text-xs hidden sm:inline">Vertex</span>
            </button>
            <button
              onClick={() => setEditMode("edge")}
              className={`p-2 rounded transition-colors flex items-center gap-1 ${
                editMode === "edge"
                  ? "bg-blue-500 text-white"
                  : "hover:bg-zinc-800"
              }`}
              title="Edge Mode (2)"
            >
              <Minus className="w-5 h-5" />
              <span className="text-xs hidden sm:inline">Edge</span>
            </button>
            <button
              onClick={() => setEditMode("face")}
              className={`p-2 rounded transition-colors flex items-center gap-1 ${
                editMode === "face"
                  ? "bg-orange-500 text-white"
                  : "hover:bg-zinc-800"
              }`}
              title="Face Mode (3)"
            >
              <Hexagon className="w-5 h-5" />
              <span className="text-xs hidden sm:inline">Face</span>
            </button>
          </div>
        )}

        {/* Transform Tools (Object Mode) */}
        {interactionMode === "object" && (
          <div className="flex items-center gap-1 px-2 border-r border-zinc-700">
            <button
              onClick={() => setTransformMode("translate")}
              className={`p-2 rounded transition-colors ${transformMode === "translate" ? "bg-blue-600 text-white" : "hover:bg-zinc-800"}`}
              title="Move (G)"
            >
              <Move className="w-5 h-5" />
            </button>
            <button
              onClick={() => setTransformMode("rotate")}
              className={`p-2 rounded transition-colors ${transformMode === "rotate" ? "bg-blue-600 text-white" : "hover:bg-zinc-800"}`}
              title="Rotate (R)"
            >
              <RotateCw className="w-5 h-5" />
            </button>
            <button
              onClick={() => setTransformMode("scale")}
              className={`p-2 rounded transition-colors ${transformMode === "scale" ? "bg-blue-600 text-white" : "hover:bg-zinc-800"}`}
              title="Scale (S)"
            >
              <Maximize2 className="w-5 h-5" />
            </button>
          </div>
        )}

        <div className="flex items-center gap-1 px-2 border-r border-zinc-700">
          <button
            onClick={duplicateSelected}
            className="p-2 hover:bg-zinc-800 rounded transition-colors"
            title="Duplicate (Shift+D)"
          >
            <Copy className="w-5 h-5" />
          </button>
          <button
            onClick={deleteSelected}
            className="p-2 hover:bg-red-900/50 hover:text-red-400 rounded transition-colors"
            title="Delete (X)"
          >
            <Trash2 className="w-5 h-5" />
          </button>
        </div>

        <div className="flex items-center gap-1 px-2">
          <div className="relative" data-add-menu="root">
            <button
              onClick={() => setIsAddMenuOpen((v) => !v)}
              className="p-2 hover:bg-zinc-800 rounded flex items-center gap-1 transition-colors"
              title="Add"
            >
              <Box className="w-5 h-5" />
              <span className="text-xs">Add</span>
            </button>
            {isAddMenuOpen && (
              <div className="absolute top-full left-0 mt-1 bg-zinc-800 border border-zinc-700 rounded shadow-xl z-50 min-w-[140px]">
                <button
                  onClick={() => addPrimitive("cube")}
                  className="w-full px-3 py-2 text-left hover:bg-zinc-700 text-sm"
                >
                  Cube
                </button>
                <button
                  onClick={() => addPrimitive("sphere")}
                  className="w-full px-3 py-2 text-left hover:bg-zinc-700 text-sm"
                >
                  Sphere
                </button>
                <button
                  onClick={() => addPrimitive("cylinder")}
                  className="w-full px-3 py-2 text-left hover:bg-zinc-700 text-sm"
                >
                  Cylinder
                </button>
                <button
                  onClick={() => addPrimitive("cone")}
                  className="w-full px-3 py-2 text-left hover:bg-zinc-700 text-sm"
                >
                  Cone
                </button>
                <button
                  onClick={() => addPrimitive("plane")}
                  className="w-full px-3 py-2 text-left hover:bg-zinc-700 text-sm"
                >
                  Plane
                </button>
                <button
                  onClick={() => addPrimitive("torus")}
                  className="w-full px-3 py-2 text-left hover:bg-zinc-700 text-sm"
                >
                  Torus
                </button>
                <button
                  onClick={() => addPrimitive("icosahedron")}
                  className="w-full px-3 py-2 text-left hover:bg-zinc-700 text-sm"
                >
                  Icosahedron
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="flex-1"></div>

        {/* Mode indicator */}
        <div className="px-3 py-1 text-xs">
          <span
            className={`px-2 py-1 rounded ${interactionMode === "edit" ? "bg-orange-600" : "bg-blue-600"}`}
          >
            {interactionMode === "edit"
              ? `Edit Mode (${editMode})`
              : "Object Mode"}
          </span>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Sidebar - Outliner */}
        <div className="w-64 bg-zinc-900 border-r border-zinc-800 flex flex-col">
          <div className="p-3 border-b border-zinc-800 font-semibold text-sm flex items-center gap-2">
            <Layers className="w-4 h-4" />
            Outliner
          </div>
          <div className="flex-1 overflow-y-auto">
            {objects.map((obj) => (
              <div
                key={obj.id}
                onClick={() => {
                  if (interactionMode === "object") {
                    selectObject(obj.object);
                  }
                }}
                className={`px-3 py-2 flex items-center justify-between cursor-pointer transition-colors ${
                  selectedObject?.uuid === obj.id
                    ? "bg-blue-600 text-white"
                    : "hover:bg-zinc-800"
                }`}
              >
                <div className="flex items-center gap-2 text-sm">
                  <Box className="w-4 h-4" />
                  <span>{obj.name}</span>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleObjectVisibility(obj.id);
                  }}
                  className="p-1 hover:bg-zinc-700 rounded"
                >
                  {obj.visible ? (
                    <Eye className="w-4 h-4" />
                  ) : (
                    <EyeOff className="w-4 h-4" />
                  )}
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Viewport */}
        <div className="flex-1 relative bg-zinc-950">
          <div ref={mountRef} className="w-full h-full" />

          {/* Viewport Controls */}
          <div className="absolute top-4 right-4 bg-zinc-900/90 backdrop-blur border border-zinc-800 rounded-lg p-2 flex flex-col gap-1">
            <button
              onClick={() => setShowGrid(!showGrid)}
              className={`p-2 rounded ${showGrid ? "bg-blue-600" : "hover:bg-zinc-800"}`}
              title="Toggle Grid"
            >
              <Grid3x3 className="w-4 h-4" />
            </button>
            <button
              onClick={zoomIn}
              className="p-2 hover:bg-zinc-800 rounded"
              title="Zoom In"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              onClick={zoomOut}
              className="p-2 hover:bg-zinc-800 rounded"
              title="Zoom Out"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
          </div>

          {/* View Mode Indicator */}
          <div className="absolute bottom-4 left-4 bg-zinc-900/90 backdrop-blur border border-zinc-800 rounded px-3 py-1 text-xs">
            Perspective View
          </div>

          {/* Edit Mode Instructions */}
          {interactionMode === "edit" && (
            <div className="absolute bottom-4 right-4 bg-zinc-900/90 backdrop-blur border border-zinc-800 rounded p-3 text-xs max-w-xs">
              <div className="font-semibold mb-2 text-orange-400">
                Edit Mode Controls
              </div>
              <div className="space-y-1 text-zinc-400">
                <div>
                  <span className="text-zinc-200">Click</span> - Select{" "}
                  {editMode}
                </div>
                <div>
                  <span className="text-zinc-200">Shift+Click</span> - Add to
                  selection
                </div>
                <div>
                  <span className="text-zinc-200">1/2/3</span> -
                  Vertex/Edge/Face mode
                </div>
                {editMode === "vertex" && (
                  <>
                    <div>
                      <span className="text-zinc-200">Arrow Keys</span> - Move
                      XY
                    </div>
                    <div>
                      <span className="text-zinc-200">PgUp/PgDn</span> - Move Z
                    </div>
                    <div>
                      <span className="text-zinc-200">+/-</span> - Scale
                      selected
                    </div>
                  </>
                )}
                {editMode === "face" && (
                  <div>
                    <span className="text-zinc-200">E</span> - Extrude faces
                  </div>
                )}
                <div>
                  <span className="text-zinc-200">Ctrl+A</span> - Select all
                </div>
                <div>
                  <span className="text-zinc-200">Tab</span> - Exit edit mode
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right Sidebar - Properties */}
        <div className="w-72 bg-zinc-900 border-l border-zinc-800 flex flex-col overflow-y-auto">
          <div className="p-3 border-b border-zinc-800 font-semibold text-sm flex items-center gap-2">
            <Settings className="w-4 h-4" />
            Properties
          </div>

          {selectedObject ? (
            <div className="p-4 space-y-4">
              {/* Edit Mode Selection Info */}
              {interactionMode === "edit" && (
                <div className="pb-4 border-b border-zinc-800">
                  <h3 className="text-sm font-semibold mb-2 text-orange-400">
                    Selection
                  </h3>
                  <div className="text-xs text-zinc-400 space-y-1">
                    {editMode === "vertex" && (
                      <div>
                        Selected Vertices:{" "}
                        <span className="text-white">
                          {selectedVertices.length}
                        </span>
                      </div>
                    )}
                    {editMode === "edge" && (
                      <div>
                        Selected Edges:{" "}
                        <span className="text-white">
                          {selectedEdges.length}
                        </span>
                      </div>
                    )}
                    {editMode === "face" && (
                      <div>
                        Selected Faces:{" "}
                        <span className="text-white">
                          {selectedFaces.length}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div>
                <h3 className="text-sm font-semibold mb-3 text-blue-400">
                  Transform
                </h3>

                <div className="space-y-3">
                  <div>
                    <label className="text-xs text-zinc-400 mb-1 block">
                      Location
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {["x", "y", "z"].map((axis) => (
                        <div key={axis}>
                          <label className="text-xs text-zinc-500">
                            {axis.toUpperCase()}
                          </label>
                          <input
                            type="number"
                            step="0.1"
                            value={objectProperties.position[axis]}
                            onChange={(e) =>
                              updatePropertyValue(
                                "position",
                                axis,
                                e.target.value,
                              )
                            }
                            className="w-full bg-zinc-800 border border-zinc-700 rounded px-2 py-1 text-xs"
                          />
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="text-xs text-zinc-400 mb-1 block">
                      Rotation
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {["x", "y", "z"].map((axis) => (
                        <div key={axis}>
                          <label className="text-xs text-zinc-500">
                            {axis.toUpperCase()}
                          </label>
                          <input
                            type="number"
                            step="1"
                            value={objectProperties.rotation[axis]}
                            onChange={(e) =>
                              updatePropertyValue(
                                "rotation",
                                axis,
                                e.target.value,
                              )
                            }
                            className="w-full bg-zinc-800 border border-zinc-700 rounded px-2 py-1 text-xs"
                          />
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="text-xs text-zinc-400 mb-1 block">
                      Scale
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {["x", "y", "z"].map((axis) => (
                        <div key={axis}>
                          <label className="text-xs text-zinc-500">
                            {axis.toUpperCase()}
                          </label>
                          <input
                            type="number"
                            step="0.1"
                            value={objectProperties.scale[axis]}
                            onChange={(e) =>
                              updatePropertyValue("scale", axis, e.target.value)
                            }
                            className="w-full bg-zinc-800 border border-zinc-700 rounded px-2 py-1 text-xs"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t border-zinc-800">
                <h3 className="text-sm font-semibold mb-2 text-blue-400">
                  Material
                </h3>
                <div className="space-y-2">
                  <div>
                    <label className="text-xs text-zinc-400 block mb-1">
                      Base Color
                    </label>
                    <input
                      type="color"
                      value={materialProperties.color}
                      onChange={(e) =>
                        applyMaterialChange({
                          ...materialProperties,
                          color: e.target.value,
                        })
                      }
                      className="w-full h-8 rounded bg-zinc-800 border border-zinc-700"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-zinc-400 block mb-1">
                      Metallic
                    </label>
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.01"
                      value={materialProperties.metalness}
                      onChange={(e) =>
                        applyMaterialChange({
                          ...materialProperties,
                          metalness: e.target.value,
                        })
                      }
                      className="w-full"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-zinc-400 block mb-1">
                      Roughness
                    </label>
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.01"
                      value={materialProperties.roughness}
                      onChange={(e) =>
                        applyMaterialChange({
                          ...materialProperties,
                          roughness: e.target.value,
                        })
                      }
                      className="w-full"
                    />
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-4 text-sm text-zinc-500 text-center">
              Select an object to view properties
            </div>
          )}
        </div>
      </div>

      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600;700&display=swap');
        
        input[type="range"] {
          -webkit-appearance: none;
          appearance: none;
          background: transparent;
          cursor: pointer;
        }
        
        input[type="range"]::-webkit-slider-track {
          background: #3f3f46;
          height: 4px;
          border-radius: 2px;
        }
        
        input[type="range"]::-webkit-slider-thumb {
          -webkit-appearance: none;
          appearance: none;
          background: #3b82f6;
          height: 14px;
          width: 14px;
          border-radius: 50%;
          margin-top: -5px;
        }
        
        input[type="range"]::-moz-range-track {
          background: #3f3f46;
          height: 4px;
          border-radius: 2px;
        }
        
        input[type="range"]::-moz-range-thumb {
          background: #3b82f6;
          height: 14px;
          width: 14px;
          border-radius: 50%;
          border: none;
        }

        input[type="number"]::-webkit-inner-spin-button,
        input[type="number"]::-webkit-outer-spin-button {
          opacity: 1;
        }
      `}</style>
    </div>
  );
}
