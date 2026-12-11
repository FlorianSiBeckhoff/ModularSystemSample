// three.js and the parts of it the TwinCAT HMI 3D view needs, packed into one file.
// The HMI loads it before CodeBehind/CupLine3D.js, which finds everything in window.CupLineThree.
// No post processing on purpose: the HMI view draws one simple pass (see PERFORMANCE in CupLine3D.js).
// Built with:  npm run tchmi   ->  HMI/Lib/three-cupline.js
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

window.CupLineThree = { THREE, GLTFLoader, OrbitControls, RoomEnvironment };
