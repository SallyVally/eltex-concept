import { Vector3 } from "three";

const direction = new Vector3();
const right = new Vector3();
const up = new Vector3();

export function cameraMove(camera, pose, elapsed, macro, roll = 0) {
  direction.copy(pose.position).sub(pose.target);
  const distance = direction.length();
  direction.normalize();
  right.set(direction.z, 0, -direction.x).normalize();
  up.crossVectors(direction, right).normalize();
  const t = elapsed * .48;
  const move = macro ? .042 : .076;
  camera.position.copy(pose.position);
  camera.position.addScaledVector(right, Math.sin(t) * distance * move);
  camera.position.addScaledVector(up, Math.sin(t*.73) * distance * move*.30);
  camera.position.addScaledVector(direction, (Math.cos(t*.8)-1) * distance * move*.23);
  camera.lookAt(pose.target);
  camera.rotateZ(roll + Math.sin(t*.61)*move*.095);
  return camera.position.distanceTo(pose.target);
}

export function studioLight(key, elapsed, macro) {
  const t = elapsed * .44;
  key.position.x = -.35 + Math.sin(t) * .28;
  key.position.z = .49 + (1-Math.cos(t)) * .12;
  key.intensity = (macro ? 2.45 : 2.15) + Math.sin(t*.81)*.28;
}
